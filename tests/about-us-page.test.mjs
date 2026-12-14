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
  assert.equal(pageSource.match(/<section className=\{styles.row\}/g)?.length, 3);
  assert.ok(stylesSource.includes("width: var(--shell-width);"));
  assert.match(stylesSource, /\.row\s*\{[^}]*border-top: 1px solid/);
});

test("shares the approved origin story and attributes it to Kuyler Chris Geldenhuys", () => {
  for (const detail of [/trade-in values/, /second-hand tractors/, /invoices/, /What is my asset worth/, /Founder of atASSET/]) {
    assert.match(pageSource, detail);
  }
  assert.match(pageSource, /South Africa’s agricultural industry/);
  assert.match(pageSource, /Kuyler Chris Geldenhuys/);
  assert.match(pageSource, /\/about\/kuyler-geldenhuys-studio\.jpg/);
  assert.ok(existsSync(new URL("../public/about/kuyler-geldenhuys-studio.jpg", import.meta.url)));
});

test("explains the four owner principles and closes with the mission", () => {
  const principles = Array.from(pageSource.matchAll(/<li><strong>([^<]+)<\/strong><\/li>/g), match => match[1]);
  assert.deepEqual(principles, [
    "What they own.",
    "What it’s worth.",
    "What it’s costing them.",
    "What to do next.",
  ]);
  assert.match(pageSource, /Owners remain in control of what they share/);
  assert.ok(pageSource.includes("<strong>take action, contribute information or do both.</strong>"));
  assert.ok(pageSource.includes("Save time. Save money. Make better decisions."));
  assert.ok(pageSource.includes("Capture once. Share with permission. Make every contribution count."));
});

test("uses sentence case labels and preserves the website canvas layout", () => {
  assertNoWebsiteReflow(stylesSource, "app/about-us/about-us.module.css");
  assert.doesNotMatch(pageSource, />\s*(?:ABOUT atASSET|FOUNDER|OUR MISSION|OUR VISION)\s*</);
  assert.doesNotMatch(stylesSource, /text-transform:\s*uppercase/);
  assert.equal(pageSource.includes("\u2014"), false);
  assert.equal(stylesSource.includes("\u2014"), false);
});
