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
            <p className={styles.headline}>One asset.<br />Multiple industries.</p>
            <p>
              An owner, a dealer and a workshop often need the same asset information.
              Why capture it three times?
            </p>
            <p>
              With atASSET, owners decide what to share, who can see it and who can add to it.
            </p>
            <p>
              A dealer can provide a valuation. A workshop can record a service. A broker
              can arrange cover. Each person can take action, contribute to the asset’s
              history or do both.
            </p>
          </div>
          <figure>
            <div className={styles.frame}>
              <Image
                src="/about/kuyler-geldenhuys.jpg"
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
              We started in South Africa’s agricultural industry, helping dealers and owners
              answer a simple question about second-hand tractors.
            </p>
            <p className={styles.question}>“What is my asset worth?”</p>
            <p>
              The information needed to answer it was scattered across invoices, spreadsheets
              and service records. We built atASSET to bring it together and make it easy to
              share with permission.
            </p>
          </div>
        </section>

        <section className={styles.row}>
          <h2>Our purpose</h2>
          <div>
            <p>We help owners answer four questions.</p>
            <ul>
              <li>What do I own?</li>
              <li>What is it worth?</li>
              <li>What is it costing me?</li>
              <li>What should I do next?</li>
            </ul>
          </div>
        </section>

        <footer className={styles.closing}>
          <strong>Save time. Save money. Make better decisions.</strong>
          <p>Built in South Africa. Built around asset owners.</p>
        </footer>
      </article>
    </main>
  );
}
