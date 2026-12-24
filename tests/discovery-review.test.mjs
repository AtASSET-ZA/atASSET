import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import ts from 'typescript';

const require = createRequire(import.meta.url);
function load(path) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(new URL('../'+path, import.meta.url),'utf8'), {
    compilerOptions: { jsx:ts.JsxEmit.ReactJSX, module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022 }
  }).outputText;
  new Function('require','exports',code)(id=>id.endsWith('.css') ? {default:{}} : require(id), exports);
  return exports;
}

test('review shows one request, account type and South African date, without a queue counter',()=>{
  const {default:Review}=load('components/DiscoveryEnquiry.tsx');
  const html=renderToStaticMarkup(createElement(Review,{
    titleId:'title', assetName:'Toyota Hilux', requesterAccountType:'dealer',
    createdAtIso:'2026-12-23T22:30:00Z', message:'Hire: Can I hire it?',
    closeButton:createElement('button',null,'Close'), busy:false
  }));
  assert.match(html,/Business .*24 Dec 2026/);
  assert.match(html,/Hire enquiry/);
  assert.match(html,/Can I hire it/);
  assert.equal((html.match(/>Approve</g)??[]).length,1);
  assert.doesNotMatch(html,/1 of|1 \/ 2/);
});

test('search recovery relaxes years and model suffixes without producing a blank search button',()=>{
  const {simplerQuery}=load('app/asset-discovery/search-recovery.tsx');
  assert.equal(simplerQuery('1980 New Holland TS90'),'New Holland TS90');
  assert.equal(simplerQuery('5075E'),'5075');
  assert.equal(simplerQuery('Toyota Hilux'),'Toyota');
  assert.equal(simplerQuery('Hilux'),'');
  assert.equal(simplerQuery('2023'),'');
});
