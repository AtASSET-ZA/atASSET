import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const contactPage = read("app/contact-us/page.tsx");
const contactStyles = read("app/contact-us/contact-us.module.css");
const rootLayout = read("app/layout.tsx");

test("offers direct calls, WhatsApp chats and email from the three contact cards", () => {
  assert.doesNotMatch(contactPage, /notFound\s*\(/);
  assert.equal(contactPage.match(/className=\{styles\.card\}/g)?.length, 3);
  assert.match(contactPage, /href="tel:\+27625721650"[\s\S]*?Call us\s*<\/a>/);
  assert.match(contactPage, /062 572 1650/);
  assert.match(read("app/contact-us/contact-channels.tsx"), /WHATSAPP_URL = 'https:\/\/wa\.me\/27625721650'/);
  assert.match(contactPage, /href=\{WHATSAPP_URL\}[\s\S]*?WhatsApp[\s\S]*?Start a chat/);
  assert.match(contactPage, /href=\{`mailto:\$\{ATASSET_CONTACT_EMAIL\}`\}[\s\S]*?Email us\s*<\/a>/);
  assert.match(read("lib/email-brand.ts"), /ATASSET_CONTACT_EMAIL = 'hello@atasset\.co\.za'/);
});

test("keeps the panel focused on support and leaves About atASSET in the footer", () => {
  assert.match(contactPage, /<h1[^>]*>How can we help\?<\/h1>/);
  assert.match(contactPage, /Get in touch with the atASSET team\./);
  assert.doesNotMatch(contactPage, /\/about-us|atasset-outline\.webp|Kuyler Chris Geldenhuys|<figure/);
  assert.match(read("components/AppFooter.tsx"), /href: ['"]\/about-us['"]/);
});

test("offers keyboard-accessible copy controls separately from contact links", () => {
  const copy = read("app/contact-us/CopyContact.tsx");
  assert.match(contactPage, /<\/a>\s*<CopyContact value=\{phone\} label="phone number"/);
  assert.match(contactPage, /<\/a>\s*<CopyContact value=\{ATASSET_CONTACT_EMAIL\} label="email address"/);
  assert.match(copy, /<button\b/);
  assert.match(copy, /aria-label=\{`Copy \$\{label\}`\}/);
  assert.match(copy, /clipboard\.writeText\(value\)/);
  assert.match(copy, /role="status"/);
  assert.match(contactPage, /\.\/contact-us\.module\.css/);
  assert.match(contactPage, /<address className={styles\.contactDetails}>/);
  assert.match(contactStyles, /\.contactLink:focus-visible/);
  assert.match(contactStyles, /\.copyButton:focus-visible/);
});

test("preserves the public layout and account guard", () => {
  assert.match(contactPage, /<AppHeader active="none"/);
  assert.match(contactPage, /await redirectAdminToAdmin\(\)/);
  assert.match(rootLayout, /<AppPatternBackground>{children}<\/AppPatternBackground>/);
  assert.equal(contactPage.includes("\u2014"), false);
});
