import PublicPageSchema from '../../components/PublicPageSchema';
import Image from "next/image";
import AppHeader from "../../components/AppHeader";
import { redirectAdminToAdmin } from "../../lib/account-access";
import { publicPageMetadata } from '../../lib/public-page-metadata';
import styles from "./about-us.module.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata = publicPageMetadata(
  '/about-us',
  'About atASSET | South African Asset Management Software',
  'See how a South African tractor valuation tool grew into a shared asset register where owners, dealers and service providers work together with permission.',
);

const industries = [
  {
    label: 'Dealers & Suppliers',
    icon: 'M3 11v9a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-9M2 9l2-6h16l2 6a3.33 3.33 0 0 1-6.67 0 3.33 3.33 0 0 1-6.66 0A3.33 3.33 0 0 1 2 9ZM8.67 9l1-6m5.66 6-1-6',
  },
  {
    label: 'Insurance',
    icon: 'M12 2 3.5 6v5c0 5.1 3.5 8.9 8.5 11 5-2.1 8.5-5.9 8.5-11V6ZM8 11.5l3 3 5-5',
  },
  {
    label: 'Finance',
    icon: 'M2 8 12 2l10 6v1H2ZM5 9v10m4.7-10v10m4.6-10v10M19 9v10M3 19h18l1 3H2Z',
  },
  {
    label: 'Accounting',
    icon: 'M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2ZM7.5 7.5h9m-9 4H8m4 0h.5m4 0h.5M7.5 15H8m4 0h.5m4 0h.5M7.5 18.5H8m4 0h.5m4 0h.5',
  },
  {
    label: 'Licensing',
    icon: 'M10 21H4V2h11l5 5v4m-6-9v6h6M7.5 11H13m-5.5 4h2m10.5.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0Zm-5.8 2.8L13 22l3.5-1.25L20 22l-1.2-3.7',
  },
  {
    label: 'Maintenance',
    icon: 'M21.6 6.4 17 11l-4-4 4.6-4.6a6.6 6.6 0 0 0-8.2 8.2L2.7 17.3a2.83 2.83 0 0 0 4 4l6.7-6.7a6.6 6.6 0 0 0 8.2-8.2ZM5 19h.1',
  },
];

function IndustryDiagram() {
  return (
    <div className={styles.diagram}>
      <svg className={styles.branches} viewBox="0 0 1120 288" preserveAspectRatio="none" aria-hidden="true">
        <path d="M326 48h24q12 0 12 12v30q0 12 12 12h78M254 144h198M254 240h80q12 0 12-12v-30q0-12 12-12h94" />
        <path d="M860 48h-60q-12 0-12 12v30q0 12-12 12H668M860 144H668M860 240h-60q-12 0-12-12v-30q0-12-12-12H668" />
        <circle cx="326" cy="48" r="6" />
        <circle cx="254" cy="144" r="6" />
        <circle cx="254" cy="240" r="6" />
        <circle cx="860" cy="48" r="6" />
        <circle cx="860" cy="144" r="6" />
        <circle cx="860" cy="240" r="6" />
      </svg>
      <ul>
        {industries.map(({ label, icon }) => (
          <li key={label}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icon} /></svg>
            {label}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default async function AboutUsPage() {
  await redirectAdminToAdmin();

  return (
    <main data-about-page>
      <AppHeader active="none" />
      <article className={styles.panel} aria-labelledby="about-title">
        <div className={styles.card}>
          <header className={styles.intro}>
            <div>
              <h1 id="about-title">About atASSET</h1>
              <p className={styles.headline}>Built in South Africa. <span>Built around asset owners.</span></p>
              <p>
                Every asset has a history, a value and a cost. atASSET brings that information together,
                helping asset owners and service providers save time, save money and make more informed decisions.
              </p>
            </div>
            <figure>
              <div className={styles.frame}>
                <Image
                  src="/about/kuyler-geldenhuys-studio.jpg"
                  alt="Kuyler Chris Geldenhuys, founder of atASSET"
                  fill
                  priority
                  sizes="360px"
                  className={styles.portrait}
                />
              </div>
              <figcaption>
                <strong>Kuyler Chris Geldenhuys</strong>
                Founder of atASSET
              </figcaption>
            </figure>
          </header>

          <section className={styles.origin}>
            <div>
              <h2>Where it all started</h2>
              <p>“What is my asset worth?”</p>
            </div>
            <div>
              <p>
                We started by helping owners and dealers agree on fair trade-in values for second-hand tractors.
              </p>
              <p>
                Owners kept repeating the same details. Yet a workshop invoice and an insurance policy could
                describe a tractor so differently that it was hard to tell they referred to the same machine.
              </p>
            </div>
          </section>
        </div>

        <section className={`${styles.card} ${styles.industries}`}>
          <h2>One asset. Multiple industries.</h2>
          <IndustryDiagram />
          <p>Your workshop can record a service. Your broker can review your cover.</p>
          <p><strong>You decide what each person can see and update.</strong></p>
        </section>

        <footer className={styles.closing}>
          <strong>Capture once. Share with permission. Make every contribution count.</strong>
        </footer>
      </article>
      <PublicPageSchema path="/about-us" />
    </main>
  );
}
