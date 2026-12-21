// Run from the repository root with node scripts/verify-modal-rows.cjs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const chromium = require('@sparticuz/chromium');
const puppeteer = require('puppeteer-core');

(async () => {
  const browser = await puppeteer.launch({
    executablePath: process.env.CANVAS_BROWSER_PATH || await chromium.executablePath(),
    args: process.env.CANVAS_BROWSER_PATH ? ['--no-sandbox'] : chromium.args,
  });
  try {
    const page = await browser.newPage();
    const css = fs.readFileSync('app/globals.css', 'utf8');
    const code = ts.transpileModule(fs.readFileSync('lib/modal-rows.ts', 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText;
    await page.setContent(`<style>
      #picker {max-height:41vh!important;overflow:auto;gap:12.8px;padding:20px!important}
      #pane {max-height:43vh;overflow:auto}
      #picker,#work,#choices {display:grid}
      #choices {grid-template-columns:1fr 1fr;max-height:195px;overflow:auto;gap:10px}
      button {height:52.5px}
      #picker button:nth-child(odd) {height:90px}
      #work div {height:55px}
      ${css.slice(css.indexOf('/* Match only measured modal lists'))}
      </style><section role="dialog">
      <div id="picker" data-asset-choice-list>${'<button>Asset</button>'.repeat(18)}</div>
      <div id="pane"><h3>Completed work</h3><div id="work" data-modal-rows="work">
      ${'<div><button>Parts</button></div>'.repeat(16)}</div><input placeholder="Other work"></div>
      <div id="choices">${'<button>Choice</button>'.repeat(15)}</div>
      <div id="form" style="max-height:40px;overflow:auto"><label><input></label><textarea></textarea></div>
      </section>`);
    await page.addScriptTag({content: 'const exports = {};'+code+';exports.installModalRows();'});
    const settle = () => page.evaluate(() => new Promise(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))));
    for (const height of [900, 630, 780]) {
      await page.setViewport({width: 1100, height});
      await settle();
      for (const id of ['picker', 'work', 'choices']) {
        for (const offset of [0, 131, 9999]) {
          await page.$eval('#'+id, (el, y) => { el.scrollTop = y; }, offset);
          await settle();
          const result = await page.$eval('#'+id, el => {
            const box = el.getBoundingClientRect();
            const visible = [...el.children].map(row => row.getBoundingClientRect())
              .filter(r => r.bottom > box.top + 1 && r.top < box.bottom - 1);
            return getComputedStyle(el).scrollSnapType === 'y mandatory' && visible.length > 0 &&
              visible.every(r => r.top >= box.top - 1 && r.bottom <= box.bottom + 1);
          });
          assert.ok(result, id+' clipped at '+height+' / '+offset);
        }
      }
    }
    await page.evaluate(() => {
      document.querySelector('#picker').innerHTML = '<button>Only result</button>';
      document.querySelector('#work').firstElementChild.innerHTML = '<input data-keyboard-flow>';
    });
    await settle();
    assert.equal(await page.$('#picker[data-fitted-rows],#work[data-fitted-rows],#form[data-fitted-rows]'), null);
    console.log('Modal row checks passed');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
