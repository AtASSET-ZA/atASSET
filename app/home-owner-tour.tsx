'use client';

import { useRef, useState } from 'react';
import styles from './home-owner-tour.module.css';

// These are captures of the actual owner tools with demo records. The public
// tour must never open a visitor's register or load an authenticated document.
const slides = [
  {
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
    title: 'Asset Values',
    image: 'asset-values',
    width: 2048, height: 1436,
    alt: 'The Hilux has an estimated 2027 value of R262 887, down R9 836 from 2026.',
    headline: 'Know what your assets are worth.',
    description: 'Track how age, usage and condition affect asset values to make better buying, selling and replacement decisions.',
    benefits: [
      'Track depreciation and forecast future asset values.',
      'Compare estimated selling, trade-in and auction prices.',
      'Discover, advertise and sell assets through atASSET.',
    ],
  },
  {
    title: 'Costs & Budgets',
    image: 'costs-and-budgets',
    width: 2570, height: 1756,
    alt: 'The Hilux has used R7 500 of its R10 000 monthly budget, with expenses broken down by category.',
    headline: 'Understand where your money goes.',
    description: 'Track the true cost of ownership and decide when to repair, retain or replace an asset.',
    benefits: [
      'Record expenses across 16 cost categories.',
      'Compare actual spending against your budgets.',
      'Identify your most expensive assets to operate.',
    ],
  },
  {
    title: 'Fuel Management',
    image: 'fuel-management',
    width: 2570, height: 1756,
    alt: 'A 60-litre diesel fill for the Hilux, with the tank balance, average consumption and fuel cost per kilometre.',
    headline: 'Know where every litre goes.',
    description: 'Monitor fuel purchases, storage and consumption to identify inefficiencies and reduce unnecessary fuel costs.',
    benefits: [
      'Monitor fuel deliveries and storage tank levels.',
      'Track fuel purchases and consumption per asset.',
      'Identify unusual consumption and stock discrepancies.',
    ],
  },
  {
    title: 'Maintenance',
    image: 'maintenance',
    width: 2570, height: 1820,
    alt: 'Upcoming checkup and service for the Hilux alongside a completed brake pad replacement.',
    headline: 'Stay ahead of breakdowns and unexpected expenses.',
    description: 'Plan services, schedule checkups and keep a complete maintenance history to reduce downtime and extend asset life.',
    benefits: [
      'Forecast upcoming services based on actual usage.',
      'Report problems and track repairs through to completion.',
      'Coordinate maintenance directly with dealers and suppliers.',
    ],
  },
  {
    title: 'Paperwork & Sharing',
    image: 'paperwork-and-sharing',
    width: 2040, height: 1428,
    alt: 'Document picker for the Hilux, with two files selected for sharing.',
    headline: 'Less paperwork. Fewer follow-ups.',
    description: 'Work directly with your broker, accountant, financier and licensing\u00a0provider without repeatedly capturing and sending the same information.',
    benefits: [
      'Keep important documents linked to each asset.',
      'Allow service providers to maintain their own sections of your register.',
      'Control exactly who can view or update your information.',
    ],
  },
  {
    title: 'Integrations',
    image: 'integrations',
    width: 1974, height: 1380,
    alt: 'Accounting software options including Sage, Xero, QuickBooks and Zoho Books.',
    headline: 'Get more from the systems you already use.',
    description: 'Connect your existing tools to atASSET and turn everyday business activity into useful information about your assets.',
    benefits: [
      <><strong>Accounting</strong> — Match supplier invoices to individual assets.</>,
      <><strong>GPS tracking</strong> — Monitor asset locations and movement history.</>,
      <><strong>Artificial intelligence</strong> — Ask questions about your asset data in plain language.</>,
    ],
  },
];

export const ownerPreviewTitles = slides.map(slide => slide.title);

function ProductPreview({ slide }: { slide: typeof slides[number] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [zoomed, setZoomed] = useState(false);
  const preview = <img src={`/home/owner/${slide.image}.webp`} alt={slide.alt} width={slide.width} height={slide.height} />;

  return <>
    <button type="button" className={styles.preview} aria-label={`Enlarge ${slide.title} preview`}
      aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
      {preview}
      <svg className={styles.expand} aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M9 4H4v5m11-5h5v5m0 6v5h-5m-6 0H4v-5" />
      </svg>
    </button>
    <dialog ref={dialog} className={styles.viewer} aria-label={`${slide.title} preview`}
      onClose={() => setZoomed(false)}
      onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      <div className={styles.toolbar}>
        <strong>{slide.title}</strong>
        <button type="button" onClick={() => setZoomed(!zoomed)}>{zoomed ? 'Fit to screen' : 'Zoom in'}</button>
        <button type="button" data-modal-close aria-label="Close preview" onClick={() => dialog.current?.close()}>×</button>
      </div>
      <div className={styles.imageArea} data-zoomed={zoomed} tabIndex={zoomed ? 0 : -1}>{preview}</div>
    </dialog>
  </>;
}

export default function HomeOwnerTour({ index, onNext }: { index: number; onNext: () => void }) {
  const slide = slides[index];
  return (
    <section className={styles.frame} aria-label="Asset Owners">
      <div className={styles.tour} data-owner-tour={slide.image}>
        <ProductPreview key={slide.image} slide={slide} />
        <div className={styles.copy}>
          <h1>{slide.title}</h1>
          <h2>{slide.headline}</h2>
          <p>{slide.description}</p>
          <ul key={slide.image}>{slide.benefits.map((benefit, position) => <li key={position}>{benefit}</li>)}</ul>
          <button type="button" className={styles.next} onClick={onNext}>
            {slides[index + 1]?.title ?? 'Explore owner packages'}
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8">
              <path d="M2 12H21M13 4L21 12L13 20" />
            </svg>
          </button>
        </div>
      </div>
    </section>
  );
}
