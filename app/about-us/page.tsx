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
  'About atASSET – South African Asset Management Platform',
  'Learn how atASSET grew from tractor valuations in South Africa to helping owners manage costs and share asset information with trusted businesses.',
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
              businesses rely on accurate asset information to make decisions and provide services.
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
              From accounting and finance to insurance, licensing and maintenance, the same asset information
              was being captured repeatedly. Often, those working with the information couldn’t even identify
              the exact asset involved.
            </p>
            <p><strong>We built atASSET to change that.</strong></p>
          </div>
        </section>

        <section className={styles.row}>
          <h2>One asset. Multiple industries.</h2>
          <div>
            <p>
              Dealers, workshops, parts suppliers, insurers, financiers and accountants all rely on asset
              information. Each has something valuable to contribute.
            </p>
            <p>
              With the owner’s permission, information can be shared, used and updated by those who need it.
            </p>
            <p>
              Whether providing a valuation, recording a service or arranging insurance, atASSET empowers
              each authorised person to <strong>take action, contribute information or do both.</strong>
            </p>
            <p>Together, these contributions build a more complete asset history.</p>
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
              <li><strong>How to manage and share their asset information effectively.</strong></li>
            </ul>
            <p>
              By connecting the right people with the right information, we help reduce repetitive administration
              and get more from every asset throughout its lifetime.
            </p>
          </div>
        </section>

        <footer className={styles.closing}>
          <strong>Capture once. Share with permission. Make every contribution count.</strong>
          <p>Built in South Africa. Built around asset owners.</p>
        </footer>
      </article>
      <PublicPageSchema path="/about-us" />
    </main>
  );
}
