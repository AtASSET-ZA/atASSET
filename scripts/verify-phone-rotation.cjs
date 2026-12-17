/* Real SiteWorkspaceZoom component in Chromium, Firefox and WebKit.
 * Feature profiles exercise API fallbacks; they are not real-device certification.
 * Install Playwright separately (see website validation workflow). */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const playwright = require(process.env.PHONE_PLAYWRIGHT_PATH || 'playwright');
const root = path.resolve(__dirname, '..');
const fixture = path.join(root, 'app/phone-rotation-validation');
const base = 'http://127.0.0.1:3037';
const gate = '[data-mobile-landscape-entry]';
async function main() {
  let server;
  try {
    await fs.mkdir(fixture, { recursive: true });
    await fs.writeFile(path.join(fixture, 'page.tsx'), 'export default function Page(){return <main><h1>Phone rotation validation</h1><input aria-label="Keyboard test" /></main>}');
    server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '-p', '3037'], {
      cwd: root, env: { ...process.env, PGHOST: '127.0.0.1', PGPORT: '5432', PGUSER: 'validation', PGPASSWORD: 'local-only', PGDATABASE: 'validation', BETTER_AUTH_SECRET: 'local-validation-only-secret' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Server startup timed out')), 60000);
      server.stdout.on('data', data => { if (data.toString().includes('Ready')) { clearTimeout(timer); resolve(); } });
      server.once('exit', code => { clearTimeout(timer); reject(Error(`Server exited: ${code}`)); });
      server.stderr.on('data', data => process.stderr.write(data));
    });
    for (const engine of (process.env.PHONE_BROWSER_ENGINES || 'chromium,firefox,webkit').split(',')) {
      const browser = await playwright[engine].launch({ headless: true });
      try {
        for (const profile of ['modern', 'legacy', 'layout-only', 'desktop-mode', 'blocked-storage', 'desktop', 'tablet', 'close-button']) {
          console.log(`Checking ${engine}: ${profile}`);
          const context = await browser.newContext({ viewport: { width: profile === 'desktop-mode' ? 980 : 390, height: 844 } });
          const page = await context.newPage();
          const errors = [];
          page.on('pageerror', error => errors.push(error.message));
          await page.route('**/api/**', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, signedIn: false, user: null, notifications: [] }) }));
          await page.addInitScript(profile => {
            const legacy = profile === 'legacy';
            const layoutOnly = profile === 'layout-only';
            const screenWidth = profile === 'desktop' ? 1920 : profile === 'tablet' ? 768 : 390;
            Object.defineProperty(screen, 'width', { configurable: true, value: screenWidth });
            Object.defineProperty(screen, 'height', { configurable: true, value: profile === 'tablet' ? 1024 : 844 });
            Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: profile === 'desktop' ? 0 : 5 });
            const orientation = new EventTarget();
            orientation.type = 'portrait-primary';
            Object.defineProperty(screen, 'orientation', { configurable: true, value: legacy || layoutOnly ? undefined : orientation });
            Object.defineProperty(window, 'orientation', { configurable: true, writable: true, value: legacy ? 0 : undefined });
            // Report no coarse primary pointer: maxTouchPoints must still detect a phone.
            const matchMedia = window.matchMedia.bind(window);
            window.matchMedia = query => {
              const media = matchMedia(query);
              if (query.includes('pointer')) Object.defineProperty(media, 'matches', { value: false });
              if (legacy) {
                Object.defineProperty(media, 'addEventListener', { value: undefined });
                Object.defineProperty(media, 'removeEventListener', { value: undefined });
              }
              return media;
            };
            if (legacy || layoutOnly) Object.defineProperty(window, 'visualViewport', { configurable: true, value: undefined });
            if (profile === 'blocked-storage') for (const key of ['sessionStorage', 'localStorage']) {
              Object.defineProperty(window, key, { configurable: true, get() { throw new DOMException('Blocked', 'SecurityError'); } });
            }
            window.rotateTestPhone = landscape => {
              if (legacy) window.orientation = landscape ? 90 : 0;
              else orientation.type = landscape ? 'landscape-primary' : 'portrait-primary';
              // Only the modern orientation event is dispatched for modern profiles.
              if (!legacy && !layoutOnly) orientation.dispatchEvent(new Event('change'));
              else window.dispatchEvent(new Event('orientationchange'));
            };
          }, profile);
          await page.goto(base + '/phone-rotation-validation', { waitUntil: 'networkidle', timeout: 120000 });
          await page.waitForSelector('[data-website-canvas]');
          if (profile === 'desktop' || profile === 'tablet') {
            assert.equal(await page.locator('[data-floating-rotate]').count(), 0);
            assert.equal(await page.locator(gate).count(), 0, `${engine}/${profile} must not show phone gate`);
          } else {
            await page.locator(gate).waitFor({ state: 'visible' });
            // A short viewport (keyboard/browser UI) must not override actual orientation.
            if (profile !== 'layout-only') {
              await page.setViewportSize({ width: 390, height: 300 });
              await page.waitForTimeout(350);
              assert.equal(await page.locator(gate).count(), 1);
            }
            await page.setViewportSize({ width: 844, height: 390 });
            await page.evaluate(() => window.rotateTestPhone(true));
            await page.locator(gate).waitFor({ state: 'hidden' });
            assert.equal(await page.locator('[data-website-canvas]').getAttribute('inert'), null);
            const guide = page.locator('[data-pinch-guide]');
            await guide.waitFor({ state: 'visible', timeout: 3500 });
            assert.equal(await guide.evaluate(el => getComputedStyle(el).pointerEvents), 'none');
            await page.mouse.click(12, 12);
            await guide.waitFor({ state: 'hidden', timeout: 1000 });
            await page.locator('[data-floating-rotate][aria-label="Rotate to portrait"]').waitFor({state:'visible'});
            if (profile === 'modern') {
              await page.locator('[data-floating-rotate]').click();
              await page.getByText('Turn your phone upright', {exact:true}).waitFor({state:'visible'});
              assert.equal(await page.evaluate(()=>document.fullscreenElement),null);
              // Use the mounted app, including global CSS and keyboard listeners.
              await page.evaluate(() => {
                const overlay = document.createElement('div');
                overlay.setAttribute('data-website-overlay', '');
                overlay.style.cssText='position:fixed;inset:0;display:grid;place-items:center;z-index:9000';
                overlay.innerHTML='<section role="dialog" style="width:600px;height:420px;background:white"><h2>Asset cost</h2><div style="height:220px"></div><input id="phone-cost" type="text" inputmode="decimal" style="font-size:14px;width:260px;height:46px"></section>';
                document.querySelector('[data-website-canvas]').append(overlay);
              });
              const input = page.locator('#phone-cost');
              // A zoomed canvas can change the browser's minimum rendered font
              // size. Compare against the same field before it receives focus.
              const before = await input.evaluate(el => {
                const rect = el.getBoundingClientRect();
                return {
                  dialogWidth: el.parentElement.getBoundingClientRect().width,
                  width: rect.width, height: rect.height,
                  font: getComputedStyle(el).fontSize,
                  scale: getComputedStyle(el).scale,
                };
              });
              await input.fill('1750.50');
              await page.waitForSelector('html[data-phone-editing]');
              await page.setViewportSize({width:844,height:165});
              await page.waitForSelector('[data-keyboard-open]');
              // Check the painted intersection (including clipping ancestors).
              // WebKit may express a zoomed client rect in logical CSS pixels.
              const state = await input.evaluate(el => new Promise(resolve => {
                const observer = new IntersectionObserver(([entry]) => {
                  observer.disconnect();
                  const host = el.closest('[data-website-overlay]');
                  const canvas = el.closest('[data-website-canvas]');
                  resolve({
                    width: el.parentElement.getBoundingClientRect().width,
                    visible: entry.intersectionRatio >= .99,
                    ratio: entry.intersectionRatio,
                    rect: el.getBoundingClientRect().toJSON(),
                    viewport: [innerHeight, visualViewport.height, visualViewport.scale],
                    scroll: [host.scrollTop,host.clientHeight,host.scrollHeight],
                    canvas: [canvas.dataset.websiteScale,canvas.getBoundingClientRect().width],
                    font: getComputedStyle(el).fontSize,
                    scale: getComputedStyle(el).scale,
                    focused: document.activeElement === el,
                    value: el.value,
                  });
                });
                requestAnimationFrame(() => requestAnimationFrame(() => observer.observe(el)));
              }));
              assert.ok(state.visible && state.focused && Math.abs(before.dialogWidth-state.width)<2, JSON.stringify(state));
              assert.equal(state.font, before.font);
              assert.equal(state.scale, before.scale);
              assert.ok(Math.abs(state.rect.width-before.width)<1 && Math.abs(state.rect.height-before.height)<1,
                JSON.stringify({before,state}));
              assert.equal(state.value,'1750.50');
              assert.equal(await page.locator(gate).count(),0);
              await input.blur();
              await page.setViewportSize({width:844,height:390});
              await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-phone-editing'));
              await input.evaluate(el=>el.closest('[data-website-overlay]').remove());
            }
            await page.setViewportSize({ width: 390, height: 844 });
            await page.evaluate(() => window.rotateTestPhone(false));
            await page.waitForTimeout(350);
            assert.equal(await page.locator(gate).count(), 0, 'Returning to portrait stays uninterrupted');
            assert.equal(await guide.count(), 0);
            await page.locator('[data-floating-rotate][aria-label="Rotate to landscape"]').waitFor({state:'visible'});
            // A new visit forgets landing in landscape. Preserve the device's
            // guide history except when testing the fresh portrait path.
            const fresh = profile === 'modern' || profile === 'blocked-storage';
            if (profile !== 'blocked-storage') {
              await page.evaluate(clearGuide => {
                sessionStorage.clear();
                if (clearGuide) {
                  localStorage.removeItem('aim4price.website-canvas.v2.pinch-guide');
                  localStorage.removeItem('aim4price.website-canvas.v2.phone-prompt');
                }
              }, fresh);
            }
            await page.reload({ waitUntil: 'networkidle' });
            await page.locator(gate).waitFor({ state: 'visible' });
            if (profile !== 'close-button') {
              await page.getByRole('button', { name: 'Click here to rotate screen', exact: true }).click();
              assert.equal(await page.locator(gate).count(), 1, 'Unsupported rotation preserves the manual prompt');
            }
            const close = profile === 'close-button';
            const action = close ? 'Close rotation prompt and continue in portrait' : 'Stay in portrait';
            await page.getByRole('button', { name: action, exact: true }).click();
            await page.locator(gate).waitFor({ state: 'hidden' });
            assert.equal(await page.locator('[data-website-canvas]').getAttribute('inert'), null);
            if (close || !fresh) {
              assert.equal(await guide.count(), 0, 'Close or an earlier viewing skips the guide');
            } else {
              await guide.waitFor({ state: 'visible', timeout: 3500 });
              const rect = await guide.boundingBox();
              assert.ok(rect.width > 320 && rect.width <= 390 && rect.height < 844);
              assert.equal(await guide.evaluate(el => getComputedStyle(el).pointerEvents), 'none');
              await page.mouse.click(195, 422);
              await guide.waitFor({ state: 'hidden', timeout: 1000 });
            }
            await page.evaluate(() => { window.dispatchEvent(new Event('pageshow')); window.rotateTestPhone(false); });
            await page.waitForTimeout(350);
            assert.equal(await page.locator(gate).count(), 0, 'Bypass survives subsequent geometry events');
            if (profile !== 'blocked-storage') {
              await page.reload({ waitUntil: 'networkidle' });
              assert.equal(await page.locator(gate).count(), 0, 'Bypass survives reload in this tab');
              assert.equal(await guide.count(), 0, 'Guide stays dismissed after reload');
              await page.evaluate(() => sessionStorage.clear());
              await page.reload({ waitUntil: 'networkidle' });
              assert.equal(await page.locator(gate).count(), close ? 1 : 0, 'Only Stay in portrait persists across visits');
              assert.equal(await guide.count(), 0, 'A new visit remembers the first guide');
              if (profile === 'modern') {
                await page.evaluate(() => {
                  sessionStorage.clear();
                  localStorage.setItem('aim4price.website-landscape-entry.v1', String(Date.now()-601000));
                });
                await page.reload({ waitUntil: 'networkidle' });
                await page.locator(gate).waitFor({state:'visible'});
              }
            }
          }
          assert.deepEqual(errors, [], `${engine}/${profile} runtime errors`);
          console.log(`PASS ${engine}: ${profile}`);
          await context.close();
        }
      } finally { await browser.close(); }
    }
  } finally {
    if (server && server.exitCode === null) {
      const exited = new Promise(resolve => server.once('exit', resolve));
      server.kill('SIGTERM');
      await exited;
    }
    await fs.rm(fixture, { recursive: true, force: true });
    await fs.rm(path.join(root, '.next/types/app/phone-rotation-validation'), { recursive: true, force: true });
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
