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
              Every asset has a history, a value and a cost. Throughout its lifetime, different people and
              businesses rely on that information to make decisions, provide services and create value.
            </p>
            <p>
              atASSET brings that information together, connecting asset owners with the industries that support them.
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
              across different industries. Valuable information was scattered across invoices, spreadsheets, paperwork
              and businesses, costing everyone time and money.
            </p>
            <p>We built atASSET to change that.</p>
          </div>
        </section>

        <section className={styles.row}>
          <h2>One asset. Multiple industries.</h2>
          <div>
            <p>
              Dealers, workshops, parts suppliers, insurers, financiers and accountants all work with assets.
              Each requires different information, provides different services and has something valuable to contribute.
            </p>
            <p>
              We believe that once information has been captured, it should be available to those who need it,
              with the owner’s permission.
            </p>
            <p>
              Whether it’s a dealer providing a valuation, a workshop recording a service or a broker arranging insurance,
              atASSET empowers each authorised person to <strong>take action, contribute information or do both.</strong>
            </p>
            <p>
              Every contribution helps build a more complete asset history, making future decisions easier and more informed.
            </p>
            <p>Owners remain in control of what they share, with whom and what others can contribute.</p>
          </div>
        </section>

        <section className={styles.row}>
          <h2>Our purpose</h2>
          <div>
            <p>To help asset owners understand four fundamental things.</p>
            <ul>
              <li><strong>What they own.</strong></li>
              <li><strong>What it’s worth.</strong></li>
              <li><strong>What it’s costing them.</strong></li>
              <li><strong>What to do next.</strong></li>
            </ul>
            <p>
              By connecting the right people with the right information, we aim to reduce repetitive administration,
              improve efficiency and help everyone involved get more from every asset throughout its lifetime.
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
