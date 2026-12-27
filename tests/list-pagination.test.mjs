import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const require = createRequire(import.meta.url);
const source = readFileSync(new URL('../components/ListPagination.tsx', import.meta.url), 'utf8');
const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
const module = { exports: {} };
new Function('require', 'module', 'exports', output)((id) => {
  if (id.endsWith('.module.css')) return new Proxy({}, { get: (_, key) => key === '__esModule' ? false : String(key) });
  if (id === 'next/link') return ({ children, ...props }) => React.createElement('a', props, children);
  if (id === './AdminSelect') {
    const src = readFileSync(new URL('../components/AdminSelect.tsx', import.meta.url), 'utf8');
    const compiled = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
    const exports = {};
    new Function('require', 'exports', compiled)(name => name === 'react' || name === 'react/jsx-runtime' ? require(name) : {}, exports);
    return exports;
  }
  return require(id);
}, module, module.exports);
const Pagination = module.exports.default;
const render = (props = {}) => renderToStaticMarkup(React.createElement(Pagination, {
  label: 'Test pages', page: 1, pageCount: 4, itemLabel: 'asset', pageSize: 6, itemCount: 23, onPageChange() {}, ...props,
}));

test('compact footer shows the exact range, arrow states and a jump control instead of page buttons', () => {
  const html = render();
  assert.match(html, /1–6 of 23 assets/);
  assert.match(html, /Page 1 of 4. Jump to page/);
  assert.doesNotMatch(html, /aria-label="Page \d+"/);
  assert.match(html, /aria-label="Previous page"[^>]*disabled/);
  assert.match(html, /aria-label="Next page"/);
  const last = render({page: 4});
  assert.match(last, /19–23 of 23 assets/);
  assert.match(last, /aria-label="Next page"[^>]*disabled/);
});

test('large totals, partial pages and groups use actual counts', () => {
  assert.match(render({page: 500, pageCount: 500, itemCount: 2995}), /2 995 of 2 995 assets/);
  assert.match(render({rangeLabel:'1–6 of 10 standalone · 15 assets total'}), /1–6 of 10 standalone · 15 assets total/);
});

test('one dropdown preserves supported sizes and the selected option', () => {
  const standard = render({onPageSizeChange() {}});
  assert.match(standard, />6 per page</);
  assert.match(standard, /Jump to page"[^>]*>1–6 of 23 assets<svg/);
  assert.doesNotMatch(standard, />Show per page<[^>]*data-admin-select/);
  assert.match(standard, /role="combobox" aria-label="Show per page"/);
  assert.match(standard, /<select[^>]*hidden=""/);
  assert.match(standard, /<option value="all">All/);
  const discovery = render({pageSize:25, pageSizeOptions:[10,25,50], onPageSizeChange() {}});
  assert.match(discovery, /<option value="25" selected=""/);
  assert.doesNotMatch(discovery, /value="all"/);
});

test('single-page and empty lists have no inactive navigation', () => {
  for (const [itemCount, text] of [[0,'0 assets'], [1,'1 asset'], [23,'1–23 of 23 assets']]) {
    const html = render({page:1, pageCount:1, pageSize:'all', itemCount});
    assert.ok(html.includes(text));
    assert.doesNotMatch(html, /Next page|Previous page|Jump to page/);
  }
});

test('server lists preserve hrefs and loading controls cannot navigate', () => {
  const html = render({pageHrefPrefix:'/billing?page='});
  assert.match(html, /href="\/billing\?page=2"/);
  assert.doesNotMatch(html, /href="\/billing\?page=0"/);
  const loading = render({disabled:true, pageHrefPrefix:'/billing?page=', onPageSizeChange() {}});
  assert.doesNotMatch(loading, /href=/);
  assert.equal((loading.match(/disabled=""/g) || []).length, 5);
});
