import type { Metadata } from 'next';
import { brandShareImage } from './public-site-origin';
import { publicSiteUrl } from './public-site-url';

export function publicPageMetadata(path: string, title: string, description: string): Metadata {
  const canonical = publicSiteUrl(path);
  const social = { title: `${title} | atASSET`, description, images: [brandShareImage()] };
  return {
    title,
    description,
    alternates: { canonical },
    openGraph: { ...social, type: 'website', siteName: 'atASSET', url: canonical },
    twitter: { ...social, card: 'summary_large_image' },
  };
}
