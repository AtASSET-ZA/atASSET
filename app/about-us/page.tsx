import Image from "next/image";
import AppHeader from "../../components/AppHeader";
import { redirectAdminToAdmin } from "../../lib/account-access";
import { publicPageMetadata } from '../../lib/public-page-metadata';
import styles from "./about-us.module.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata = publicPageMetadata(
  '/about-us',
  "About Us",
  "See how atASSET helps owners share asset information with dealers, workshops and brokers while staying in control of who can view and update it.",
);

export default async function AboutUsPage() {
  await redirectAdminToAdmin();

  return (
    <main className={styles.page}>
      <AppHeader active="none" />
      <article className={styles.panel} aria-labelledby="about-title">
        <header className={styles.intro}>
          <div>
            <h1 id="about-title">About atASSET</h1>
            <p className={styles.headline}>Save time. Save money. Make better decisions.</p>
            <p>
              Every asset has a story. From the day it’s purchased to the day it’s sold, its value, usage,
              condition and costs continually change.
            </p>
            <p>
              atASSET brings <strong>asset information</strong> together in one place, empowering owners and
              the businesses that support them to share knowledge, work more efficiently and make better decisions.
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

        <section className={styles.row}>
          <h2>Where it all started</h2>
          <div>
            <p>
              atASSET began in South Africa’s agricultural industry, helping machinery dealers and asset owners
              establish fair trade-in values for second-hand tractors.
            </p>
            <p>
              What started with a simple question, <em>“What is my asset worth?”</em>, revealed a much bigger opportunity.
            </p>
            <p>
              We recognised that the same asset information was being requested, captured and communicated repeatedly
              across different industries. From accountants preparing financial records and financiers assessing
              applications to insurers arranging cover and administrators managing licence renewals, everyone relied
              on much of the same information.
            </p>
            <p>
              Yet this information was often scattered across invoices, spreadsheets, policy schedules, finance
              agreements and licence documents. Those working with it often had little context about the actual
              asset, making it difficult to identify exactly which asset was being referred to. This led to
              unnecessary administration, misunderstandings and costly mistakes, costing everyone time and money.
            </p>
            <p>We built atASSET to change that.</p>
          </div>
        </section>

        <section className={styles.row}>
          <h2>One asset. Multiple industries.</h2>
          <div>
            <p>
              Throughout an asset’s lifetime, dealers, workshops, parts suppliers, insurers, financiers, accountants
              and licensing authorities all rely on asset information. Each has different requirements, but all
              benefit from knowing exactly which asset they are working with and having access to the relevant information.
            </p>
            <p>
              We believe that once asset information has been captured, it should be available to those who need it,
              with the owner’s permission.
            </p>
            <p>
              Whether it’s a dealer providing a valuation, a workshop recording a service, an accountant updating
              financial records, a financier assessing an application, a broker arranging insurance or an administrator
              renewing a licence, atASSET empowers each authorised person to <strong>take action, contribute information or do both.</strong>
            </p>
            <p>
              Every contribution builds a more complete and reliable asset history, reducing repetitive administration,
              improving accuracy and helping everyone make better decisions.
            </p>
            <p><strong>Owners remain in control of what they share, with whom and what others can contribute.</strong></p>
          </div>
        </section>

        <section className={styles.row}>
          <h2>Our purpose</h2>
          <div>
            <p>To empower asset owners to:</p>
            <ul>
              <li><strong>Know what they own.</strong></li>
              <li><strong>Understand what it’s worth.</strong></li>
              <li><strong>Control what it costs.</strong></li>
              <li><strong>Manage and share asset information effectively.</strong></li>
            </ul>
            <p>
              By connecting the right people with the right asset information, we aim to reduce repetitive administration,
              improve efficiency and help everyone involved make better decisions throughout an asset’s lifetime.
            </p>
          </div>
        </section>

        <footer className={styles.closing}>
          <strong>Capture once. Share with permission. Make every contribution count.</strong>
          <p>Built in South Africa. Built around asset owners.</p>
        </footer>
      </article>
    </main>
  );
}
