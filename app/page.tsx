import PublicPageSchema from '../components/PublicPageSchema';
import { redirectAdminToAdmin } from '../lib/account-access';
import AppHeader from '../components/AppHeader';
import HomeHeroExperience from './home-hero-experience';
import HomeRoleSelector from './home-role-selector';
import styles from './page.module.css';
import { publicSiteUrl } from '../lib/public-site-url';

export const metadata = { alternates: { canonical: publicSiteUrl('/') } };

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export default async function HomePage() {
  await redirectAdminToAdmin();

  return (
    <main className={styles.page} data-home-page data-public-photo="home">
      <AppHeader active="home" brandAlignment="working-column" />

      <HomeHeroExperience />

      <HomeRoleSelector />
      <PublicPageSchema path="/" />
    </main>
  );
}
