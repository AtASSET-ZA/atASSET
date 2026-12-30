import PublicPageSchema from '../components/PublicPageSchema';
import { redirectAdminToAdmin } from '../lib/account-access';
import AppHeader from '../components/AppHeader';
import HomeJourney from './home-journey';
import { publicSiteUrl } from '../lib/public-site-url';

export const metadata = { alternates: { canonical: publicSiteUrl('/') } };

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const session = await redirectAdminToAdmin();

  return (
    <main data-home-page>
      <HomeJourney signedIn={Boolean(session?.user?.id)}>
        <AppHeader active="home" brandAlignment="working-column" />
      </HomeJourney>
      <PublicPageSchema path="/" />
    </main>
  );
}
