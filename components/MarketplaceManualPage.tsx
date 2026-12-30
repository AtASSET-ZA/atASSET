import { redirect } from 'next/navigation';
import AdvertCreator from './AdvertCreator';
import { PageHelpHeading } from './PageHelp';
import AppHeader from './AppHeader';
import OwnerAppNav from '../app/owner-app/owner-app-nav';
import registerStyles from '../app/asset-register/page.module.css';
import { getMarketplaceManualAccess } from '../lib/marketplace-manual-access';
import { advertProfileIdentity, normalizeAdBrandSnapshot } from '../lib/ad-studio';
import { listAdBrandKits } from '../lib/ad-studio-db';
import { isMiddlemanAccountSubtype } from '../lib/middleman-account';
import styles from './AdStudioClient.module.css';

export default async function MarketplaceManualPage({ realm = '' }: { realm?: '' | '/dealer' | '/middleman' | '/owner-app' }) {
  const access = await getMarketplaceManualAccess();
  if (!access) redirect(realm ? `${realm}/login` : '/auth');
  const { profile, userId } = access;
  const dealer = profile.accountType === 'dealer';
  const kits = dealer ? await listAdBrandKits(userId) : [];
  const identity = { logoUrl: profile.logoUrl, businessName: profile.businessName,
    email: profile.marketplaceEmail || profile.email, website: profile.websiteUrl };
  const fallbackBrand = normalizeAdBrandSnapshot({
    templateId: 'photo-first', ...(dealer ? identity : advertProfileIdentity(identity)),
    contactName: profile.marketplaceSellerName || profile.displayName || profile.name,
    phone: profile.marketplacePhone || profile.phone,
  })!;
  return <>
    {!realm ? <AppHeader active="marketplace" /> : realm === '/owner-app' ? <OwnerAppNav /> : null}
    <main className={`${styles.page} ${realm === '/dealer' || realm === '/middleman' ? styles.dealerPage : ''}`}>
    <div className={styles.titlePanel}>
      <section className={registerStyles.businessRegisterTitleBlock}>
        <div className={registerStyles.businessRegisterTitleCard}>
          <PageHelpHeading topic="marketplaceCreate"><h1>CREATE ADVERT</h1></PageHelpHeading>
        </div>
      </section>
    </div>
    <AdvertCreator kits={kits} fallbackBrand={fallbackBrand} initialManual ownerAdvert={!dealer}
      includeShowroom={dealer} publishEndpoint="/api/marketplace/manual"
      marketplaceHref={realm ? `${realm}/marketplace` : '/marketplace/browse'}
      middlemanMode={isMiddlemanAccountSubtype(profile.accountSubtype)}
      assetRegisterHref={realm === '/owner-app' ? '/owner-app/assets' : realm ? '/dealer/inventory' : '/asset-register'}
      estimateHref={`${realm}/valuation?marketplace=1`} />
  </main>
  </>;
}
