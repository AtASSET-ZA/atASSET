import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildAssetRegisterSummaryReportHtml } from '../lib/report-print.ts';

const client = readFileSync(new URL('../app/asset-register/asset-register-client.tsx', import.meta.url), 'utf8');
const row = { asset: 'TEST custom drill', type: 'Tools', year: '2022', value: 'R 1' };
const disposal = {method:'Sold', date:'28 December 2026', proceeds:'R 101 excl. VAT', transfer:'Transferred'};
const report = rows => buildAssetRegisterSummaryReportHtml({ownerName:'QA', generatedAt:'Today', stats:[], rows});

test('selected and full PDFs show the disposal on its own asset, separate from valuation', () => {
  for (const rows of [[{...row,disposal}], [row,{...row,disposal}]]) {
    const html = report(rows);
    for (const value of Object.values(disposal)) assert.ok(html.includes('>'+value+'<'), value);
    assert.equal(html.split('>Disposal date<').length, 2);
  }
  assert.doesNotMatch(report([row]), />Disposal method</);
  assert.doesNotMatch(report([{...row,disposal:{...disposal,proceeds:undefined,transfer:'<unsafe>'}}]), />Proceeds<|<unsafe>/);
  assert.match(client,/disposedMode && asset.disposal && !externalShareReportScope/);
  assert.match(client,/proceeds: valuesRestricted \? undefined/);
});

test('disposal confirmation preserves the selected name and Add assets prefers the open register for either role', () => {
  assert.match(client, /<DisposalConfirmation[\s\S]*?title=\{disposalCandidateAsset.title\}/);
  const picker = client.slice(client.indexOf('function openAddAssetChoiceModal'),client.indexOf('function closeAddAssetDestinationModal'));
  assert.match(picker,/currentRegisterId = String\(activeRegister\?\.id \|\| .*activeRegisterId.*\|\| primaryId/);
  assert.doesNotMatch(picker,/isDealerAccountRegister/);
});
