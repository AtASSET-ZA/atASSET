import PublicPageSchema from '../../components/PublicPageSchema';
import { ATASSET_CONTACT_EMAIL } from '../../lib/email-brand';
import { publicPageMetadata } from '../../lib/public-page-metadata';
import AppHeader from "../../components/AppHeader";
import { redirectAdminToAdmin } from "../../lib/account-access";
import { EmailIcon, WhatsAppIcon, WHATSAPP_URL } from './contact-channels';
import CopyContact from "./CopyContact";
import styles from "./contact-us.module.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const phone = '062 572 1650';

export const metadata = publicPageMetadata(
  '/contact-us',
  'Contact atASSET – Support & Enquiries',
  `Contact atASSET for help getting started, using your account or managing your assets. Call ${phone} or email ${ATASSET_CONTACT_EMAIL}.`,
);

function PhoneIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7.2 3.8 4.8 5.2c-.8.5-1.1 1.4-.8 2.3 2 6.1 6.4 10.5 12.5 12.5.9.3 1.8 0 2.3-.8l1.4-2.4-4.1-2-1.3 1.8c-3.2-1.3-6.1-4.2-7.4-7.4l1.8-1.3-2-4.1Z" />
    </svg>
  );
}

export default async function ContactUsPage() {
  await redirectAdminToAdmin();

  return (
    <main className={styles.page} data-contact-page>
      <AppHeader active="none" />
      <section className={styles.panel} aria-labelledby="contact-title">
        <h1 id="contact-title">How can we help?</h1>
        <p>Get in touch with the atASSET team.</p>
        <div className={styles.branches} aria-hidden="true" />
        <address className={styles.contactDetails}>
          <div className={styles.card}>
            <a href="tel:+27625721650" className={styles.contactLink} aria-label={`Call us on ${phone}`}>
              <span className={styles.contactIcon}><PhoneIcon /></span>
              Call us
            </a>
            <CopyContact value={phone} label="phone number" />
          </div>
          <div className={styles.card}>
            <a href={WHATSAPP_URL} className={styles.contactLink} target="_blank" rel="noopener noreferrer">
              <span className={styles.contactIcon}><WhatsAppIcon className={styles.whatsAppMark} /></span>
              WhatsApp
              <span className={styles.detail}>Start a chat</span>
            </a>
          </div>
          <div className={styles.card}>
            <a href={`mailto:${ATASSET_CONTACT_EMAIL}`} className={styles.contactLink} aria-label={`Email us at ${ATASSET_CONTACT_EMAIL}`}>
              <span className={styles.contactIcon}><EmailIcon /></span>
              Email us
            </a>
            <CopyContact value={ATASSET_CONTACT_EMAIL} label="email address" />
          </div>
        </address>
      </section>
      <PublicPageSchema path="/contact-us" />
    </main>
  );
}
