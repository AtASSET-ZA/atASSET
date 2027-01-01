import { publicSiteUrl } from '../../../lib/public-site-url';
import { notFound } from 'next/navigation';
import AppHeader from '../../../components/AppHeader';
import { FeatureSchema } from '../../../components/PublicPageSchema';
import { redirectAdminToAdmin } from '../../../lib/account-access';
import { publicFeatures } from '../../../lib/public-features';
import { publicPageMetadata } from '../../../lib/public-page-metadata';
import HomeFeatureGuides from '../../home-feature-guides';
import HomeJourney from '../../home-journey';

export const dynamic = 'force-dynamic';

type Props = { params: { feature: string } };

function getFeature({ params }: Props) {
  const feature = publicFeatures.find(item => item.path === '/features/' + params.feature);
  if (!feature) notFound();
  return feature;
}

export function generateMetadata(props: Props) {
  const { path, title, description, image } = getFeature(props);
  const metadata = publicPageMetadata(path, title, description);
  const images = [{ url: publicSiteUrl(image), alt: title }];
  return {
    ...metadata,
    openGraph: { ...metadata.openGraph, images },
    twitter: { ...metadata.twitter, images },
    robots: { index: true, follow: true, 'max-image-preview': 'large' as const },
  };
}

export default async function FeaturePage(props: Props) {
  const feature = getFeature(props);
  const session = await redirectAdminToAdmin();

  return (
    <main data-home-page>
      <div>
        <HomeJourney initialStep={feature.step} signedIn={Boolean(session?.user?.id)}>
          <AppHeader active="home" brandAlignment="working-column" />
        </HomeJourney>
      </div>
      {/* Keep the shared directory available without using it for feature snippets. */}
      <div data-nosnippet="">
        <HomeFeatureGuides />
      </div>
      <FeatureSchema feature={feature} />
    </main>
  );
}
