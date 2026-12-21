/* Exercise owner bulk costs in a real browser with fixture requests only. */
const assert = require('node:assert/strict'),
  fs = require('node:fs/promises'),
  path = require('node:path'),
  { spawn } = require('node:child_process'),
  puppeteer = require('puppeteer-core');
const root = path.resolve(__dirname, '..'),
  fixture = path.join(root, 'app/business/bulk-cost-validation');
async function main() {
  let server, browser;
  try {
    await fs.mkdir(fixture, { recursive: true });
    await fs.writeFile(
      path.join(fixture, 'page.tsx'),
      `'use client';
import Client from '../../my-invoices/my-invoices-client';
export default function Page(){return <Client showAppHeader={false}/>}`,
    );
    server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '-p', '3038'], {
      cwd: root,
      env: {
        ...process.env,
        PGHOST: '127.0.0.1',
        PGPORT: '5432',
        PGUSER: 'fixture',
        PGPASSWORD: 'fixture-only',
        PGDATABASE: 'fixture',
        BETTER_AUTH_SECRET: 'fixture-only-shared-cost',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error('Next startup timed out')), 90000);
      server.stdout.on('data', (d) => {
        if (d.toString().includes('Ready')) {
          clearTimeout(timeout);
          resolve();
        }
      });
      server.stderr.on('data', (d) => process.stderr.write(d));
    });
    browser = await puppeteer.launch({
      executablePath:
        process.env.CANVAS_BROWSER_PATH || (await require('@sparticuz/chromium').executablePath()),
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--no-zygote'],
      headless: true,
    });
    const page = await browser.newPage(),
      errors = [],
      writes = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setRequestInterception(true);
    const asset = {
      id: '10000000-0000-4000-8000-000000000001',
      title: '2023 Toyota Hilux',
      kind: 'vehicle',
      categoryLabel: 'Vehicle',
      yearModel: 2023,
      usageReading: 42000,
      usageMetric: 'km',
      condition: 'good',
      value: 350000,
      selectedMethod: 'manual',
      serialNumber: 'TEST-001',
      meta: 'TEST-001',
    };
    page.setDefaultTimeout(10000);
    page.on('request', (r) => {
      const u = new URL(r.url());
      if (!u.pathname.startsWith('/api/')) return r.continue();
      if (r.method() === 'POST' && u.pathname === '/api/my-invoices') writes.push(JSON.parse(r.postData()));
      const data = u.pathname.includes('session')
        ? null
        : {
            ok: true,
            assets: [asset, { ...asset, id: '20000000-0000-4000-8000-000000000002', serialNumber: 'TEST-002' }],
            invoices: [],
            budgets: [],
            requests: [],
            count: 1,
          };
      return r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
    });
    const click = async (text) => {
      await page.waitForFunction(
        (text) =>
          [...document.querySelectorAll('button')].some(
            (n) =>
              !n.disabled &&
              n.offsetWidth &&
              (n.innerText.trim().endsWith(text) || n.querySelector('strong')?.textContent === text),
          ),
        {},
        text,
      );
      await page.$$eval(
        'button',
        (nodes, text) =>
          nodes
            .find(
              (n) =>
                !n.disabled &&
                n.offsetWidth &&
                (n.innerText.trim().endsWith(text) || n.querySelector('strong')?.textContent === text),
            )
            .click(),
        text,
      );
    };
    async function open(width, height) {
      await page.setViewport({ width, height, hasTouch: width < 500, isMobile: width < 500 });
      await page.goto('http://127.0.0.1:3038/business/bulk-cost-validation', {
        waitUntil: 'networkidle0',
        timeout: 150000,
      });
      await page.evaluate(() =>
        document.querySelector('[data-mobile-landscape-entry] [data-modal-close]')?.click(),
      );
      await page.waitForSelector('[data-mobile-landscape-entry]', { hidden: true });
      await click('Add Cost');
      await page.waitForSelector('[data-bulk-choices]');
      const cols = await page.$$eval(
        '[data-bulk-choices] button:has(strong)',
        (buttons) => new Set(buttons.map((b) => b.offsetLeft)).size,
      );
      console.log('columns', width, cols);
      if (width > 500) assert.equal(cols, 2);
      await click('Bulk upload');
      await page.waitForSelector('#bulk-title');
    }
    async function fits() {
      const box = await page.$eval('[aria-labelledby="bulk-title"]', (el) => {
        const b = el.getBoundingClientRect();
        return [
          b.left,
          b.right,
          b.bottom,
          innerWidth,
          innerHeight,
          el.scrollWidth - el.clientWidth,
          el.scrollHeight - el.clientHeight,
        ];
      });
      console.log('bounds', box);
      assert(box[0] >= -1 && box[1] <= box[3] + 1 && box[2] <= box[4] + 1 && box[5] <= 1 && box[6] <= 1);
    }
    try {
      await open(1440, 800);
      await fits();
      assert.equal(await page.evaluate(() => document.body.innerText.includes('See an example')), false);
      await click('Add in a sheet');
      await click('Review costs');
      await page.waitForSelector('input[aria-invalid=true]');
      await page.type('[aria-label="Supplier name row 1"]', 'Workshop');
      await page.click('[aria-label="Close bulk upload"]');
      await click('Keep editing');
      await click('Back');
      await click('Discard');
      await click('Import file');
      await click('Paste cells');
      const data =
        'Asset\tSupplier\tDate\tCategory\tTotal\tVAT\n2023 Toyota Hilux\tWorkshop\t13/11/2026\tRepairs\t115\t15\nTEST-002\tWorkshop\t13/11/2026\tRepairs\t115\t15';
      await page.focus('textarea[aria-label="Paste spreadsheet cells"]');
      await page.keyboard.sendCharacter(data);
      await click('Check columns');
      assert.equal(await page.$('[aria-label=Worksheet]'), null);
      await click('Edit sheet');
      await fits();
      await page.waitForSelector('[data-match=many]');
      await page.select('[aria-label="Select asset row 1"]', asset.id);
      await page.click('[aria-label="Select row 2"]');
      await click("Exclude selected");
      await click('Review costs');
      await fits();
      assert.equal(await page.$('[aria-label="Invoice number row 1"]'), null);
      await click('Import 1 cost');
      await page.waitForFunction(() => !document.querySelector('#bulk-title'));
      assert.equal(writes.length, 1);
      assert.equal(writes[0].bulk.length, 1);
      assert.equal(writes[0].bulk[0].assetId, asset.id);
      await open(390, 844);
      await fits();
      await click('Import file');
      await fits();
      const file = path.join(fixture, 'test.csv');
      await fs.writeFile(
        file,
        'Asset,Supplier,Date,Category,Total,VAT\nTEST-001,Workshop,13/11/2026,Repairs,115,15',
      );
      await (await page.waitForSelector('[aria-label="Upload cost file"]')).uploadFile(file);
      assert.equal(await page.$('[aria-label=Worksheet]'), null);
      await click('Edit sheet');
      await fits();
      await click('Review costs');
      await fits();
      assert.equal(await page.$('[aria-label="Invoice number row 1"]'), null);
      await click('Import 1 cost');
      await page.waitForFunction(() => !document.querySelector('#bulk-title'));
      assert.equal(writes.length, 2);
      assert.deepEqual(errors, []);
      console.log(
        'PASS spreadsheet editing, validation, matches, exclusion, discard, paste and CSV on desktop/mobile',
      );
    } catch (e) {
      console.log(errors.slice(0, 3), await page.evaluate(() => document.body.innerText.slice(-530)));
      throw e;
    }
  } finally {
    if (browser) await browser.close();
    if (server) {
      server.kill('SIGTERM');
      await new Promise((resolve) => server.once('exit', resolve));
    }
    await fs.rm(fixture, { recursive: true, force: true });
    await fs.rm(path.join(root, '.next/types/app/business/bulk-cost-validation'), {
      recursive: true,
      force: true,
    });
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
