import { publicPageMetadata } from '../../lib/public-page-metadata';
import Image from "next/image";
import Link from "next/link";
import AppHeader from "../../components/AppHeader";
import { redirectAdminToAdmin } from "../../lib/account-access";
import styles from "./about-us.module.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata = publicPageMetadata(
  '/about-us',
  "About Us",
  "Discover how atASSET grew from South African tractor valuations into a platform that helps owners manage assets, control costs and make better decisions.",
);

const principles = [
  {
    title: "Know what you own.",
    detail: "Keep your assets, documents, photographs, specifications and ownership records organised in one place, accessible whenever you need them.",
  },
  {
    title: "Know what it’s worth.",
    detail: "Understand how age, usage, condition and market factors influence asset values. Keep track of current and replacement values throughout ownership.",
  },
  {
    title: "Know what it’s costing you.",
    detail: "Monitor fuel, maintenance, repairs and other ownership expenses. Compare actual expenditure against budgets, identify unnecessary costs and understand operating efficiency.",
  },
  {
    title: "Know what to do next.",
    detail: "Use your asset history, valuations, maintenance records and financial information to make informed decisions about servicing, repairing, insuring, replacing or selling your assets.",
  },
];

export default async function AboutUsPage() {
  await redirectAdminToAdmin();

  return (
    <main className={styles.page}>
      <AppHeader active="none" />
      <div className={styles.shell}>
        <header className={styles.intro}>
          <h1>About atASSET</h1>
          <p>Asset Management, Valuation &amp; Cost Control</p>
        </header>

        <section className={styles.story} aria-labelledby="purpose">
          <div>
            <h2 id="purpose" className={styles.label}>Our purpose</h2>
            <p className={styles.lead}>
              To help asset owners save time, save money and make better decisions.
            </p>
            <p>
              Whether you own a single vehicle, manage a farming operation or oversee a fleet of machinery and equipment,
              understanding what you own, what it costs and how efficiently it operates is essential.
            </p>
            <p>
              We built atASSET to give asset owners greater control over their assets, their expenses and the decisions
              that affect their financial future.
            </p>
          </div>
          <div className={styles.origin}>
            <div>
              <h2>Where it all started</h2>
              <p>
                atASSET began in South Africa’s agricultural industry, helping machinery dealers and asset owners
                establish fair trade-in values for second-hand tractors.
              </p>
              <p>It started with one simple question.</p>
              <p className={styles.question}>What is my asset worth?</p>
              <p>
                As we developed, we realised that understanding an asset’s value was only one part of a much bigger picture.
              </p>
              <p>
                What is it costing me to operate? Am I maintaining it correctly? Is it performing efficiently?
                Am I adequately insured? When should I repair, replace or sell it?
              </p>
              <p>
                The information needed to answer these questions was often scattered across invoices, spreadsheets,
                service records, paperwork and different businesses.
              </p>
              <p>That realisation shaped what atASSET is today.</p>
            </div>
            <figure>
              <div className={styles.frame}>
                <Image src="/about/kuyler-geldenhuys.jpg" alt="Kuyler Chris Geldenhuys, founder of atASSET"
                  fill priority sizes="260px" className={styles.portrait} />
              </div>
              <figcaption>
                <strong>Kuyler Chris Geldenhuys</strong>
                Founder of atASSET
              </figcaption>
            </figure>
          </div>
        </section>

        <section className={styles.principles} aria-labelledby="principles">
          <h2 id="principles">Four things every asset owner should know</h2>
          <ol>
            {principles.map(({ title, detail }, index) => (
              <li key={title}>
                <span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                <h3>{title}</h3>
                <p>{detail}</p>
              </li>
            ))}
          </ol>
        </section>

        <div className={styles.ownership}>
          <section>
            <h2>Putting owners in control</h2>
            <div>
              <p>
                Unexpected breakdowns, rising operating costs, missed maintenance and unplanned expenses can have
                a significant impact on any household or business.
              </p>
              <p>
                We believe asset owners should be able to identify potential problems earlier, plan future expenditure
                and understand where their money is going.
              </p>
              <p>
                Every feature we develop serves a practical purpose, whether that’s reducing administration,
                preventing unnecessary expenditure, improving efficiency or supporting a better decision.
              </p>
            </div>
          </section>
          <section>
            <h2>Connecting the people around your assets</h2>
            <div>
              <p>Asset ownership involves more than the owner alone.</p>
              <p>
                Dealers, workshops, suppliers, insurance brokers, financial service providers and other businesses
                all play an important role throughout an asset’s lifetime.
              </p>
              <p>
                atASSET brings these relationships together by allowing owners to share selected assets and
                information with businesses they trust.
              </p>
              <p>
                Owners remain in control of who they share with, what information is available and who can
                contribute to their asset records.
              </p>
              <p>Better collaboration means more complete information, less duplication and better service for everyone involved.</p>
            </div>
          </section>
          <section>
            <h2>Making technology work for you</h2>
            <div>
              <p>We believe technology should simplify asset ownership.</p>
              <p>
                Through intelligent reporting, artificial intelligence and integrations with accounting, tracking
                and communication platforms, we are working towards reducing manual administration and making
                asset information more useful.
              </p>
              <p>
                Our goal is to help owners spend less time capturing and searching for information and more time acting on it.
              </p>
            </div>
          </section>
          <section>
            <h2>Where we’re heading</h2>
            <div>
              <p>Our vision is to build a connected ecosystem that supports asset owners throughout the entire ownership journey.</p>
              <p>
                From purchasing and financing an asset to operating, maintaining, insuring and eventually replacing or
                selling it, we want to help owners achieve better financial and operational outcomes.
              </p>
              <p>
                We see opportunities to help owners source parts, compare costs, access trusted service providers,
                negotiate better terms, discover new opportunities and unlock more value from the assets they already own.
              </p>
              <p>As atASSET grows, our commitment remains the same.</p>
            </div>
          </section>
        </div>

        <section className={styles.mission} aria-labelledby="mission">
          <h2 id="mission" className={styles.label}>Our mission</h2>
          <p className={styles.lead}>
            To simplify asset ownership, improve efficiency and help asset owners make their money and their assets work harder for them.
          </p>
          <p>Built in South Africa. Built around asset owners.</p>
          <p><strong>Save time. Save money. Make better decisions.</strong></p>
          <div className={styles.heroActions}>
            <Link className={styles.primaryAction} href="/auth#signup">Get started</Link>
            <Link className={styles.secondaryAction} href="/contact-us">Get in touch</Link>
          </div>
        </section>
      </div>
    </main>
  );
}
