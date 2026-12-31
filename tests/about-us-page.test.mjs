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
  assert.match(pageSource, /<main data-about-page>/);
  assert.ok(stylesSource.includes("width: var(--shell-width);"));
  assert.match(stylesSource, /data-background='dark'/);
});

const copy = pageSource.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");

test("pairs the approved introduction with the original founder portrait", () => {
  assert.ok(copy.includes("Built in South Africa. Built around asset owners."));
  assert.ok(copy.includes("Every asset has a history, a value and a cost. atASSET brings that information together, helping asset owners and service providers save time, save money and make more informed decisions."));
  assert.match(pageSource, /alt="Kuyler Chris Geldenhuys, founder of atASSET"/);
  assert.match(pageSource, /<figcaption>[\s\S]*?<strong>Kuyler Chris Geldenhuys<\/strong>\s*Founder of atASSET/);
  assert.ok(pageSource.includes("/about/kuyler-geldenhuys-studio.jpg"));
  assert.ok(existsSync(new URL("../public/about/kuyler-geldenhuys-studio.jpg", import.meta.url)));
});

test("explains the valuation story and the challenge of identifying the same asset", () => {
  for (const detail of ["What is my asset worth?", "fair trade-in values for second-hand tractors",
    "a workshop invoice and an insurance policy", "hard to tell they referred to the same machine"]) {
    assert.ok(copy.includes(detail), detail);
  }
});

test("connects all six industries to the same asset and explains owner control", () => {
  const labels = Array.from(pageSource.matchAll(/label: '([^']+)'/g), match => match[1]);
  assert.deepEqual(labels, ["Dealers & Suppliers", "Insurance", "Finance", "Accounting", "Licensing", "Maintenance"]);
  assert.ok(stylesSource.includes("/valuation/asset-cube.webp"));
  assert.ok(existsSync(new URL("../public/valuation/asset-cube.webp", import.meta.url)));
  assert.ok(copy.includes("Your workshop can record a service. Your broker can review your cover."));
  assert.ok(copy.includes("You decide what each person can see and update."));
  assert.ok(copy.includes("Capture once. Share with permission. Make every contribution count."));
  assert.doesNotMatch(pageSource, /Our purpose/);
});

test("uses sentence case labels and preserves the website canvas layout", () => {
  assertNoWebsiteReflow(stylesSource, "app/about-us/about-us.module.css");
  assert.doesNotMatch(pageSource, />\s*(?:ABOUT atASSET|FOUNDER|OUR MISSION|OUR VISION)\s*</);
  assert.doesNotMatch(stylesSource, /text-transform:\s*uppercase/);
  assert.equal(pageSource.includes("\u2014"), false);
  assert.equal(stylesSource.includes("\u2014"), false);
});
