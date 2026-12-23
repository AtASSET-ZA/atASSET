import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const client = read("app/asset-discovery/asset-discovery-client.tsx");
const recentAdvertsClient = read(
  "app/asset-discovery/recently-advertised-client.tsx",
);
const css = read("app/asset-discovery/page.module.css");

test("desktop Discovery has no filter button, modal or hidden filter handlers", () => {
  assert.doesNotMatch(client, /isFilterModalOpen|openDiscoveryFilterModal|closeDiscoveryFilterModal|resetDiscoveryFilters|DiscoveryFilterDropdown|discovery-filter-title|activeDiscoveryFilterLabel/);
  assert.doesNotMatch(css, /\.discoveryFilterModal/);
  assert.match(client, /aria-label="Search Asset Discovery"/);
  assert.match(client, /if \(compactAppMode && province !== "all"\)/);
  assert.match(client, /if \(compactAppMode && type !== "all"\)/);
});

test("Manage my assets and Account use the same inline Discovery settings modal", () => {
  const account = read("app/account/account-client.tsx");
  const manage = read("app/asset-discovery/manage-assets.tsx");
  assert.doesNotMatch(client + manage, /href="\/account#discovery-settings/);
  assert.match(manage, /<DiscoverySettingsModal/);
  assert.match(account, /<DiscoverySettingsModal/);
  assert.match(account, /const discoveryReturnHash = "#discovery-settings-from-discovery"/);
  assert.match(account, /window\.location\.hash === "#discovery-settings"[\s\S]*?openDiscoveryEditor\(\)/);
});

test("Advertised assets has inline status and date filters without a filter modal", () => {
  assert.doesNotMatch(recentAdvertsClient, /FilterIcon|RecentAdvertFilterDropdown|filterOpen|openFilterModal|resetFilters/);
  assert.match(recentAdvertsClient, /params\.set\("status", status/);
  assert.match(recentAdvertsClient, /params\.set\("period", period/);
  assert.match(recentAdvertsClient, /aria-pressed=\{status === card.value\}/);
  assert.doesNotMatch(css, /\.recentAdvertFilter/);
  assert.match(recentAdvertsClient, /Search advertised assets/);
  assert.match(recentAdvertsClient, /View Marketplace/);
});
