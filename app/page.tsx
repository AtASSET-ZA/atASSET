import PublicPageSchema from '../components/PublicPageSchema';
import { redirectAdminToAdmin } from '../lib/account-access';
import AppHeader from '../components/AppHeader';
import HomeFeatureGuides from './home-feature-guides';
import HomeJourney from './home-journey';
import { publicSiteUrl } from '../lib/public-site-url';

export const metadata = { alternates: { canonical: publicSiteUrl('/') } };

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const session = await redirectAdminToAdmin();

  return (
    <main data-home-page>
      {/* Keep the sticky tour within its own scroll area, above the feature guide. */}
      <div>
        <HomeJourney signedIn={Boolean(session?.user?.id)}>
          <AppHeader active="home" brandAlignment="working-column" />
        </HomeJourney>
      </div>
      <HomeFeatureGuides />
      <PublicPageSchema path="/" />
    </main>
  );
}
