'use client';

import dynamic from 'next/dynamic';
import { useRef, useState, type ReactNode } from 'react';
import styles from './home-owner-tour.module.css';

const HomeCoverReview = dynamic(() => import('./home-cover-review'), { ssr: false });

// Use static demo records and an illustrative AI conversation. Public previews
// must never open a visitor's register, documents or connected assistant.
export const ownerSlides = [
  {
    slug: 'owner-asset-register',
    title: 'Asset Register',
    image: 'asset-register',
    width: 2594, height: 1810,
    alt: 'Demo register showing a 2023 Toyota Hilux Single Cab valued at R272 723, including VAT.',
    headline: 'Everything you own, in one place.',
    description: 'Give every asset a digital home and spend less time searching through spreadsheets, folders and paperwork.',
    benefits: [
      'Organise assets across multiple businesses and locations.',
      'Group related assets and track their combined value.',
      'Access asset information instantly using QR\u00a0codes.',
    ],
  },
  {
    slug: 'owner-asset-values',
    title: 'Asset Values',
    image: 'asset-values',
    width: 2048, height: 1436,
    alt: 'The Hilux has an estimated 2027 value of R262 887, down R9 836 from 2026.',
    headline: 'Know what your assets are worth.',
    description: 'Understand how age, usage and condition affect asset values to make better buying, selling and replacement decisions.',
    benefits: [
      'Calculate indicative market values.',
      'Track depreciation and forecast future asset values.',
      'Compare estimated selling, trade-in and auction prices.',
    ],
  },
  {
    slug: 'owner-asset-sharing',
    title: 'Asset Sharing',
    image: 'asset-sharing',
    width: 2040, height: 1428,
    alt: 'Choose who to share with inside atASSET. Dealer or Supplier is highlighted alongside finance and accounting, insurance and licence renewal.',
    headline: 'Share once. Stay in control.',
    description: 'Connect directly with the businesses you work with without repeatedly sending the same asset information.',
    benefits: [
      'Share maintenance schedules and parts information with dealers and suppliers.',
      'Give brokers, accountants and financiers access to relevant records.',
      'Control exactly what each business can view or update.',
    ],
  },
  {
    slug: 'owner-costs-budgets',
    title: 'Costs & Budgets',
    image: 'costs-and-budgets',
    width: 2570, height: 1756,
    alt: 'The Hilux has used R7 500 of its R10 000 monthly budget, with expenses broken down by category.',
    headline: 'Know what each asset costs to keep.',
    description: 'Understand the true cost of ownership and decide when to repair, retain or replace an asset.',
    benefits: [
      'Track expenses across 16 cost categories.',
      'Compare actual spending against your budgets.',
      'Identify your most expensive assets to operate.',
    ],
  },
  {
    slug: 'owner-fuel',
    title: 'Fuel Management',
    image: 'fuel-management',
    width: 2570, height: 1756,
    alt: 'A 60-litre diesel fill for the Hilux, with the tank balance, average consumption and fuel cost per kilometre.',
    headline: 'Know where every litre goes.',
    description: 'Monitor fuel purchases, storage and consumption to identify inefficiencies and reduce unnecessary fuel costs.',
    benefits: [
      'Track fuel deliveries, tank levels and stock discrepancies.',
      'Record fuel purchases and usage per asset.',
      'Identify unusual consumption and changes in fuel efficiency.',
    ],
  },
  {
    slug: 'owner-maintenance',
    title: 'Maintenance',
    image: 'maintenance',
    width: 2570, height: 1820,
    alt: 'Upcoming checkup and service for the Hilux alongside a completed brake pad replacement.',
    headline: 'Stay ahead of breakdowns and unexpected expenses.',
    description: 'Plan maintenance around actual usage to reduce downtime and extend the life of your assets.',
    benefits: [
      'Forecast upcoming services and schedule checkups.',
      'Report problems with photos and track repairs to completion.',
      'Coordinate maintenance directly with dealers and suppliers.',
    ],
  },
  {
    slug: 'owner-paperwork',
    title: 'Paperwork',
    image: 'paperwork',
    width: 2800, height: 1960,
    alt: 'Finance, insurance, licence and accounting records for the 2023 Toyota Hilux Single Cab.',
    headline: 'Less paperwork. Fewer headaches.',
    description: 'Keep insurance, finance, accounting and licensing information connected to the assets it belongs to.',
    benefits: [
      'Review insurance premiums and insured values per asset.',
      'Keep financial records and supporting documents together.',
      'Access important paperwork when you need it most.',
    ],
  },
  {
    slug: 'owner-integrations',
    title: 'Integrations',
    image: 'integrations',
    width: 1974, height: 1380,
    alt: 'Accounting software options including Sage, Xero, QuickBooks and Zoho Books.',
    headline: 'Get more from the systems you already use.',
    description: 'Connect your existing tools to atASSET to reduce manual capturing and bring important asset information together.',
    benefits: [
      <><strong>Accounting</strong> — Match supplier invoices to individual assets.</>,
      <><strong>GPS tracking</strong> — Monitor asset locations and movement history.</>,
      <><strong>WhatsApp</strong> — Share asset information and maintenance details directly.</>,
    ],
  },
  {
    slug: 'owner-artificial-intelligence',
    title: 'Artificial Intelligence',
    image: 'artificial-intelligence',
    width: 2109, height: 1476,
    alt: 'Example ChatGPT conversation about the Hilux. December spending totals R7 500, leaving R2 500. Fuel accounts for 55%, services 20%, insurance 15% and repairs 10%.',
    headline: 'Understand your assets simply by asking.',
    description: 'Connect your AI assistant to atASSET and turn complex asset information into clear answers, comparisons and reports.',
    benefits: [
      'Ask questions about your assets in everyday language.',
      'Identify spending trends, unusual costs and maintenance needs.',
      'Prepare personalised summaries and tables to review and share.',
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
const audienceNames = {
  owner: 'Asset Owners', dealer: 'Dealers & Suppliers', insurance: 'Insurance',
  licensing: 'Licensing', finance: 'Finance', accounting: 'Accounting',
};
type Audience = keyof typeof audienceNames;

function ProductPreview({ slide, audience }: { slide: Slide; audience: Audience }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [zoomed, setZoomed] = useState(false);
  const [review, setReview] = useState<'card' | 'viewer' | null>(null);
  const preview = <img src={`/home/${audience}/${slide.image}.webp`} alt={slide.alt} width={slide.width} height={slide.height} />;

  // The amber row opens a demo from either size of the preview. The other
  // areas retain the standard enlarge and zoom behaviour.
  function withReview(content: ReactNode, source: 'card' | 'viewer') {
    if (slide.slug !== 'insurance-cover-review') return content;
    return <div className={styles.interactivePreview}>
      {content}
      <button type="button" className={styles.reviewTarget} aria-label="Review cover" aria-haspopup="dialog"
        onClick={() => {
          if (source === 'viewer') dialog.current?.close();
          setReview(source);
        }} />
    </div>;
  }

  return <>
    {withReview(<button type="button" className={styles.preview} aria-label={`Enlarge ${slide.title} preview`}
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
    {review && <HomeCoverReview onClose={() => {
      setReview(null);
      if (review === 'viewer') dialog.current?.showModal();
    }} />}
  </>;
}

export default function HomeTour({ audience, slides, index, onNext }: {
  audience: Audience;
  slides: Slide[];
  index: number;
  onNext: () => void;
}) {
  const slide = slides[index];
  return (
    <section className={styles.frame} aria-label={audienceNames[audience]}>
      <div className={styles.tour} data-owner-tour={audience === 'owner' ? slide.image : undefined}
        data-dealer-tour={audience === 'dealer' ? slide.image : undefined}
        data-insurance-tour={audience === 'insurance' ? slide.image : undefined}
        data-licensing-tour={audience === 'licensing' ? slide.image : undefined}
        data-finance-tour={audience === 'finance' ? slide.image : undefined}
        data-accounting-tour={audience === 'accounting' ? slide.image : undefined}>
        <ProductPreview key={slide.slug} slide={slide} audience={audience} />
        <div className={styles.copy}>
          <h1>{slide.title}</h1>
          <h2>{slide.headline}</h2>
          <p>{slide.description}</p>
          <ul key={slide.image}>{slide.benefits.map((benefit, position) => <li key={position}>{benefit}</li>)}</ul>
          <button type="button" className={styles.next} onClick={onNext}>
            {slides[index + 1]?.title ?? (audience === 'owner' ? 'Explore owner packages' : 'Explore business packages')}
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8">
              <path d="M2 12H21M13 4L21 12L13 20" />
            </svg>
          </button>
        </div>
      </div>
    </section>
  );
}
