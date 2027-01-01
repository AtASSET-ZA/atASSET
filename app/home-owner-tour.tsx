'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import styles from './home-owner-tour.module.css';
import type { ShowcaseAsset } from './home-showcase';
import { assetPreview } from './home-asset-examples';

const HomeFinanceComparison = dynamic(() => import('./home-finance-comparison'), { ssr: false });
const HomeCoverReview = dynamic(() => import('./home-cover-review'), { ssr: false });

// Use static demo records and an illustrative AI conversation. Public previews
// must never open a visitor's register, documents or connected assistant.
export const ownerSlides = [
  {
    slug: 'owner-asset-register',
    title: 'Asset Register',
    image: 'asset-register',
    width: 2594, height: 1810,
    alt: 'Digital asset register with a 2023 Toyota Hilux Single Cab, its photo and a value of R272 723 including VAT.',
    headline: 'Everything you own, in one place.',
    description: 'Find an asset’s photos, documents and history in one record.',
    benefits: [
      'Organise assets by business and location.',
      'Group related assets and track their combined value.',
      'Switch between insurance, finance, accounting and licence views.',
    ],
  },
  {
    slug: 'owner-asset-values',
    title: 'Asset Values',
    image: 'asset-values',
    width: 2048, height: 1436,
    alt: 'Asset value projection for the Hilux showing an estimated R262 887 in 2027, down R9 836 from 2026.',
    headline: 'Know what your assets are worth.',
    description: 'Compare today’s estimate with next year’s projected value.',
    benefits: [
      'See how usage and condition affect future value.',
      'Explore estimated selling, trade-in and auction prices.',
      'Check what a replacement could cost.',
    ],
  },
  {
    slug: 'owner-asset-sharing',
    title: 'Asset Sharing',
    image: 'asset-sharing',
    width: 2040, height: 1428,
    alt: 'Choose who to share with inside atASSET. Dealer or Supplier is highlighted alongside finance and accounting, insurance and licence renewal.',
    headline: 'Share the work. Stay in control.',
    description: 'Give trusted dealers and service providers access to the information they need to help keep your assets up to date.',
    benefits: [
      'Choose which assets and information to share.',
      'Select “View only” or “Allow updating”.',
      'Reduce repeated requests for information.',
    ],
  },
  {
    slug: 'owner-costs-budgets',
    title: 'Costs & Budgets',
    image: 'costs-and-budgets',
    width: 2570, height: 1756,
    alt: 'The Hilux has used R7 500 of its R10 000 monthly budget, with expenses broken down by category.',
    headline: 'Know what each asset really costs you.',
    description: 'Connect your accounting system and track expenses against individual assets to make better repair and replacement decisions.',
    benefits: [
      'Track expenses across 16 cost categories.',
      'Compare actual spending against your budgets.',
      'Identify which assets cost the most to keep.',
    ],
  },
  {
    slug: 'owner-fuel',
    title: 'Fuel Management',
    image: 'fuel-management',
    width: 2570, height: 1756,
    alt: 'A 60-litre diesel fill for the Hilux, with the tank balance, average consumption and fuel cost per kilometre.',
    headline: 'Know where every litre goes.',
    description: 'Track fuel consumption while keeping asset usage up to date and helping predict when maintenance is due.',
    benefits: [
      'Check tank levels and spot stock differences.',
      'Record each fill against the asset that used it.',
      'Track fuel cost per kilometre or operating hour.',
    ],
  },
  {
    slug: 'owner-maintenance',
    title: 'Maintenance',
    image: 'maintenance',
    width: 2570, height: 1820,
    alt: 'Upcoming checkup and service for the Hilux alongside a completed brake pad replacement.',
    headline: 'Stay ahead of breakdowns.',
    description: 'Plan services and checkups around how you use each asset.',
    benefits: [
      'See when the next service is due by date or usage.',
      'Report problems with photos and track repairs.',
      'Coordinate work with dealers and suppliers.',
    ],
  },
  {
    slug: 'owner-paperwork',
    title: 'Paperwork',
    image: 'paperwork',
    width: 2800, height: 1960,
    alt: 'Finance, insurance, licence and accounting records for the 2023 Toyota Hilux Single Cab.',
    headline: 'One asset. One complete record.',
    description: 'Keep the information your bank, insurer and accountant need together, without maintaining multiple separate registers.',
    benefits: [
      'Review insurance premiums, cover and insured values.',
      'Access finance agreements and purchase invoices.',
      'Track licence renewals and find supporting documents.',
    ],
  },
  {
    slug: 'owner-integrations',
    title: 'Integrations',
    image: 'integrations',
    width: 1974, height: 1380,
    alt: 'Accounting integration options for linking asset costs with Sage, Xero, QuickBooks and Zoho Books.',
    headline: 'Less manual work. More control.',
    description: 'Use the tools you already work with to help keep your asset information accurate and up to date.',
    benefits: [
      <><strong>Accounting</strong> — Match supplier bills to assets by serial number or VIN.</>,
      <><strong>GPS tracking</strong> — Check locations and movement history.</>,
      <><strong>WhatsApp</strong> — Share asset and maintenance details.</>,
    ],
  },
  {
    slug: 'owner-artificial-intelligence',
    title: 'Artificial Intelligence',
    image: 'artificial-intelligence',
    width: 2109, height: 1476,
    alt: 'Example ChatGPT conversation about the Hilux. December spending totals R7 500, leaving R2 500. Fuel accounts for 55%, services 20%, insurance 15% and repairs 10%.',
    headline: 'Get answers in plain language.',
    description: 'Give a compatible AI assistant read-only access to your atASSET records.',
    benefits: [
      'Ask how much you spent on an asset this month.',
      'Compare costs and spot unusual spending.',
      'Prepare summaries and tables to review and share.',
    ],
  },
];

type Slide = {
  slug: string;
  title: string;
  image: string;
  width: number;
  height: number;
  alt: string;
  headline: string;
  description: string;
  benefits: ReactNode[];
};
export const audienceNames = {
  owner: 'Asset Owners', dealer: 'Dealers & Suppliers', insurance: 'Insurance',
  licensing: 'Licensing', finance: 'Finance', accounting: 'Accounting',
};
type Audience = keyof typeof audienceNames;

function screenshotUrl(audience: Audience, slide: Slide) {
  return `/home/${audience}/${slide.image}.webp`;
}

function useAdjacentPreviews(audience: Audience, asset: ShowcaseAsset, slides: Slide[], index: number) {
  const requested = useRef(new Set<string>());
  useEffect(() => {
    // The shed, laptop and drill reuse the visible responsive artwork for every step.
    if (audience === 'owner' && asset !== 'hilux') return;
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (connection?.saveData) return;

    const seen = requested.current;
    seen.add(screenshotUrl(audience, slides[index]));
    // Give the active screenshot a head start and skip steps the visitor scrolls past.
    const timer = window.setTimeout(() => {
      for (const slide of [slides[index + 1], slides[index - 1]]) {
        if (!slide) continue;
        const src = screenshotUrl(audience, slide);
        if (seen.has(src)) continue;
        seen.add(src);
        const image = new window.Image();
        image.fetchPriority = 'low';
        image.onerror = () => { seen.delete(src); };
        image.src = src;
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [audience, asset, slides, index]);
}

function ProductPreview({ slide, audience, asset }: { slide: Slide; audience: Audience; asset: ShowcaseAsset }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [zoomed, setZoomed] = useState(false);
  const [review, setReview] = useState<'card' | 'viewer' | null>(null);
  const finance = slide.slug === 'finance-asset-value-security';
  const interactive = finance || slide.slug === 'insurance-cover-review';
  const Comparison = finance ? HomeFinanceComparison : HomeCoverReview;
  const example = audience === 'owner' ? assetPreview(asset, slide.slug) : null;
  const preview = example ?? <img src={screenshotUrl(audience, slide)} alt={slide.alt} width={slide.width} height={slide.height} />;

  // The amber row opens a demo from either size of the preview. The other
  // areas retain the standard enlarge and zoom behaviour.
  function withReview(content: ReactNode, source: 'card' | 'viewer') {
    if (!interactive) return content;
    return <div className={styles.interactivePreview} data-tour-panel={source === 'card' || undefined}>
      {content}
      <button type="button" className={styles.reviewTarget} aria-label={finance ? 'Compare' : 'Review cover'} aria-haspopup="dialog"
        onClick={() => {
          if (source === 'viewer') dialog.current?.close();
          setReview(source);
        }} />
    </div>;
  }

  return <>
    {withReview(<button type="button" className={styles.preview} data-tour-panel={!interactive || undefined}
      aria-label={`Enlarge ${slide.title} preview`}
      aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
      {preview}
      <svg className={styles.expand} aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M9 4H4v5m11-5h5v5m0 6v5h-5m-6 0H4v-5" />
      </svg>
    </button>, 'card')}
    <dialog ref={dialog} className={styles.viewer} aria-label={`${slide.title} preview`}
      onClose={() => { if (!review) setZoomed(false); }}
      onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      <div className={styles.toolbar}>
        <strong>{slide.title}</strong>
        <button type="button" onClick={() => setZoomed(!zoomed)}>{zoomed ? 'Fit to screen' : 'Zoom in'}</button>
        <button type="button" data-modal-close aria-label="Close preview" onClick={() => dialog.current?.close()}>×</button>
      </div>
      <div className={styles.imageArea} data-zoomed={zoomed} tabIndex={zoomed ? 0 : -1}>
        {withReview(preview, 'viewer')}
      </div>
    </dialog>
    {review && <Comparison onClose={() => {
      setReview(null);
      if (review === 'viewer') dialog.current?.showModal();
    }} />}
  </>;
}

export default function HomeTour({ audience, slides, index, onNext, onPackages, asset, exampleName }: {
  asset: ShowcaseAsset;
  exampleName?: string;
  audience: Audience;
  slides: Slide[];
  index: number;
  onNext: () => void;
  onPackages: () => void;
}) {
  useAdjacentPreviews(audience, asset, slides, index);
  const slide = slides[index];
  const owner = audience === 'owner';
  const next = slides[index + 1];
  const finish = exampleName ? 'Full owner tour' : owner ? 'Explore owner packages' : 'Explore business packages';
  const primary = <button type="button" className={styles.next} onClick={onNext}>{next?.title ?? finish}</button>;
  return (
    <section className={styles.frame} aria-label={audienceNames[audience]} data-compact-phone-actions={owner || undefined}>
      <div className={styles.tour} style={{ '--preview-aspect': slide.width / slide.height } as CSSProperties}
        data-owner-tour={audience === 'owner' ? slide.image : undefined}
        data-dealer-tour={audience === 'dealer' ? slide.image : undefined}
        data-insurance-tour={audience === 'insurance' ? slide.image : undefined}
        data-licensing-tour={audience === 'licensing' ? slide.image : undefined}
        data-finance-tour={audience === 'finance' ? slide.image : undefined}
        data-accounting-tour={audience === 'accounting' ? slide.image : undefined}>
        <ProductPreview asset={asset} key={slide.slug} slide={slide} audience={audience} />
        <div className={styles.copy} data-tour-panel>
          {owner && (
            <span id="owner-progress" className={styles.position}>
              {audienceNames.owner} · {exampleName && `${exampleName} · `}{index + 1} of {slides.length}
            </span>
          )}
          <h1 aria-describedby={owner ? 'owner-progress' : undefined} data-long={slide.title.length > 16 || undefined}>{slide.title}</h1>
          <h2>{slide.headline}</h2>
          <p>{slide.description}</p>
          <ul key={slide.image}>{slide.benefits.map((benefit, position) => <li key={position}>{benefit}</li>)}</ul>
          {next || exampleName ? (
            <div className={styles.actions}>
              {primary}
              <button type="button" className={styles.packages} onClick={onPackages}>View subscriptions</button>
            </div>
          ) : primary}
        </div>
      </div>
    </section>
  );
}
