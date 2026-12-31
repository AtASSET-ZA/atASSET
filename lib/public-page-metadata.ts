import type { Metadata } from 'next';
import { brandShareImage } from './public-site-origin';
import { publicSiteUrl } from './public-site-url';

export function publicPageMetadata(path: string, title: string, description: string): Metadata {
  const canonical = publicSiteUrl(path);
  const brandedTitle = title.includes('atASSET') ? title : `${title} | atASSET`;
  const social = { title: brandedTitle, description, images: [brandShareImage()] };
  return {
    title: { absolute: brandedTitle },
    description,
    alternates: { canonical },
    openGraph: { ...social, type: 'website', locale: 'en_ZA', siteName: 'atASSET', url: canonical },
    twitter: { ...social, card: 'summary_large_image' },
  };
}
