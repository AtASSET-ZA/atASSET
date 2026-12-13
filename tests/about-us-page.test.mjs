import { assertNoWebsiteReflow } from './helpers/site-layout-audit.mjs';
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const pageSource = read("app/about-us/page.tsx");
const stylesSource = read("app/about-us/about-us.module.css");
const rootLayoutSource = read("app/layout.tsx");

test("publishes About Us with the existing public layout and account guard", () => {
  assert.doesNotMatch(pageSource, /notFound\s*\(/);
  assert.match(pageSource, /<AppHeader active="none"/);
  assert.match(pageSource, /await redirectAdminToAdmin\(\)/);
  assert.doesNotMatch(pageSource, /<AppPatternBackground>/);
  assert.match(rootLayoutSource, /<AppPatternBackground>{children}<\/AppPatternBackground>/);
  assert.match(pageSource, /<article className=\{styles.panel\}/);
  assert.equal(pageSource.match(/<section className=\{styles.row\}/g)?.length, 2);
  assert.match(stylesSource, /\.row\s*\{[^}]*border-top: 1px solid/);
});

test("shares the approved origin story and attributes it to Kuyler Chris Geldenhuys", () => {
  for (const detail of [/share with permission/, /second-hand tractors/, /invoices/, /What is my asset worth/, /Founder of atASSET/]) {
    assert.match(pageSource, detail);
  }
  assert.match(pageSource, /South Africa’s agricultural industry/);
  assert.match(pageSource, /Kuyler Chris Geldenhuys/);
  assert.match(pageSource, /\/about\/kuyler-geldenhuys\.jpg/);
  assert.ok(existsSync(new URL("../public/about/kuyler-geldenhuys.jpg", import.meta.url)));
});

test("explains the four owner principles and closes with the mission", () => {
  const questions = Array.from(pageSource.matchAll(/<li>([^<]+)<\/li>/g), match => match[1]);
  assert.deepEqual(questions, [
    "What do I own?",
    "What is it worth?",
    "What is it costing me?",
    "What should I do next?",
  ]);
  assert.match(pageSource, /owners decide what to share, who can see it and who can add to it/);
  assert.match(pageSource, /take action, contribute to the asset’s\s+history or do both/);
  assert.match(pageSource, /Save time. Save money. Make better decisions./);
});

test("uses sentence case labels and preserves the website canvas layout", () => {
  assertNoWebsiteReflow(stylesSource, "app/about-us/about-us.module.css");
  assert.doesNotMatch(pageSource, />\s*(?:ABOUT atASSET|FOUNDER|OUR MISSION|OUR VISION)\s*</);
  assert.doesNotMatch(stylesSource, /text-transform:\s*uppercase/);
  assert.equal(pageSource.includes("\u2014"), false);
  assert.equal(stylesSource.includes("\u2014"), false);
});
