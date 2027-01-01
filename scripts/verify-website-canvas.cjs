/* Real-component browser regression checks. No database or authenticated account required.
 * The temporary fixture route exists only while this command runs.
 * CANVAS_BROWSER_PATH may select an installed Chromium; CANVAS_BASELINE_URL adds native comparisons.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const puppeteer = require('puppeteer-core');
const chromium = require('@sparticuz/chromium');
const setVat = require('../tests/helpers/vat-switch.cjs');
const root = path.resolve(__dirname, '..');
const output = process.env.CANVAS_OUTPUT_DIR || path.join(root, '.next/canvas-validation');
const widths = [1440, 1920, 1600, 1366, 1280, 1024, 768, 430];
const storyRoute = '/canvas-validation?page=story';
// Deliberately differ from default prices and terms to catch hardcoded offers.
const homeOffers = {
  billingHeld: false, terms: { trial_days: 21, monthly_credits: 650 },
  plans: [[9900, 99900], [25000, 250000], [39900, 399900]].flatMap((rates, index) =>
    ['monthly', 'annual'].map((interval, i) => ({
      key: `owner-band-${index + 1}-${interval}`, accountType: 'owner', enabled: true,
      amountCents: rates[i], interval, version: 1,
    }))).concat([
      { key: 'business-standard-monthly', accountType: 'business', enabled: true, amountCents: 22000, interval: 'monthly', version: 1 },
      { key: 'business-standard-annual', accountType: 'business', enabled: true, amountCents: 220000, interval: 'annual', version: 1 },
    ]),
};
const user = { id:'canvas-fixture', name:'Canvas Test Owner', email:'canvas@example.invalid', accountType:'owner', accountSubtype:null };
const profile = { userId:user.id,name:user.name,displayName:user.name,email:user.email,accountType:'owner',accountSubtype:'',logoUrl:'',extraPhotoUrls:[],businessName:'Test farm',phone:'',province:'Gauteng',townCity:'Test town',addressLine1:'',addressLine2:'',websiteUrl:'',vatNumber:'',notes:'',marketplaceSellerName:'',marketplacePhone:'',marketplaceEmail:'',marketplaceLocation:'',partnerServices:'',partnerBrandFocus:'',partnerDescription:'',partnerDirectoryStatus:'inactive',partnerLatitude:null,partnerLongitude:null,partnerServiceRadiusKm:null,discoveryParticipationEnabled:false,partnerDirectoryEnabled:false,createdAtIso:null,updatedAtIso:null };
const delay = ms => new Promise(resolve=>setTimeout(resolve,ms));
async function checkAssetImportLayout(page) {
  const dialog = '[aria-labelledby="add-asset-choice-title"]';
  const footer = dialog + ' footer';
  await page.click(dialog + ' [data-tone="green"]');
  await page.waitForSelector(dialog + ' [data-tone="amber"]');
  await page.click(dialog + ' [data-tone="amber"]');
  await page.waitForSelector(dialog + ' input[type="file"]');
  await page.click(dialog + ' [aria-label="Import source"] button:last-child');
  const paste = dialog + ' textarea';
  await page.waitForSelector(paste);
  async function checkFrame() {
    const frame = await page.$eval(dialog, node => {
      const header = node.querySelector('header').getBoundingClientRect();
      const footer = node.querySelector('footer');
      const body = node.querySelector('[data-parts-import]').parentElement.getBoundingClientRect();
      const bounds = footer.getBoundingClientRect();
      const reachable = [...footer.querySelectorAll('button')].every(button => {
        const rect = button.getBoundingClientRect();
        return document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)?.closest('button') === button;
      });
      return { fits: header.top >= -1 && bounds.bottom <= innerHeight + 1,
        separate: header.bottom <= body.top + 1 && body.bottom <= bounds.top + 1, reachable };
    });
    assert.deepEqual(frame, {fits:true, separate:true, reachable:true}, 'Import header, scroll area and footer have separate hit targets');
  }
  await checkFrame();
  assert.ok(await page.$eval(paste, input => {
    const hint = document.getElementById(input.getAttribute('aria-describedby'));
    return hint && hint.getBoundingClientRect().bottom <= input.getBoundingClientRect().top + 1;
  }), 'Paste guidance stays with its input');
  await page.type(paste, ['Asset name','Make','Model','Category','Year','Serial / VIN','Usage','Usage unit','Current value'].join('\t'));
  await page.click(footer + ' button:last-child');
  const last = dialog + ' button[aria-label="Match column 9"]';
  await page.waitForSelector(last);
  await checkFrame();
  await page.$eval(last, el => el.scrollIntoView({block:'end', behavior:'instant'}));
  await checkFrame();
  assert.ok(await page.$eval(last, button => {
    const r = button.getBoundingClientRect();
    return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('button') === button;
  }), 'The last mapping control can be reached above the footer');
  assert.equal(await page.$eval(footer + ' button:last-child', b => b.textContent), 'Start blank sheet');
  await page.click(footer + ' button:last-child');
  await page.waitForSelector('input[aria-label="Asset name row 1"]');
  assert.equal(await page.$eval('input[aria-label="Serial / VIN row 1"]', input => input.value), '');
}

async function checkBusinessPreviews(page, width, { clickLabel, step, href, wheel, keyStep }, { audience, role, tour }) {
  const panel = `[data-${audience.toLowerCase()}-tour]`;
  const previews = `nav[aria-label="${audience} previews"] a`;
  const first = tour[0][0];
  assert.equal(await href(role), '#' + first);
  await page.click(role);
  await step(first);
  assert.deepEqual(await page.$$eval(previews, links => links.map(link => [link.hash, link.getAttribute('aria-label')])),
    tour.map(([slug, title]) => ['#' + slug, title]));
  await keyStep('ArrowDown', tour[1][0]);
  await clickLabel('Back');
  await step(first);
  await clickLabel('View subscriptions');
  await step(first.split('-')[0] + '-packages');
  if (audience === 'Dealer') {
    // After a shortcut from the first preview, nested choices must return
    // to that preview, not the last slide or a duplicate package screen.
    await page.waitForSelector('[data-business-option="paid"]', {visible:true});
    await page.click('[data-business-option="paid"]');
    await step('dealer-paid');
    await page.click('[data-business-help="hosting"]');
    await step('dealer-hosting');
    await page.click('[data-band="2"]');
    await page.click('[data-business-use-range]');
    await step('dealer-paid');
    await page.click('[data-business-compare]');
    await step('dealer-packages');
    await page.click('[data-business-option="paid"]');
    await step('dealer-paid');
    assert.equal(await href('[data-business-signup]'), businessSignup('monthly','','host-2'));
    await clickLabel('Back');
    await step('dealer-packages');
  }
  await clickLabel('Back');
  await page.mouse.move(0, 0);
  const images = new Set();
  for (const [index, [slug, title]] of tour.entries()) {
    await step(slug);
    assert.deepEqual(await page.$$eval(previews + '[aria-current="step"]', links => links.map(link => link.hash)), ['#' + slug]);
    assert.equal(await page.$eval(panel + ' h1', el => el.textContent.trim()), title);
    assert.equal(await page.$$eval(panel + ' li', items => items.filter(item => item.textContent.trim()).length), 3);
    const image = await page.$eval(panel + ' img', async img => {
      await img.decode();
      return { src: img.currentSrc, alt: img.alt.trim(),
        declared: [Number(img.getAttribute('width')), Number(img.getAttribute('height'))],
        actual: [img.naturalWidth, img.naturalHeight] };
    });
    assert.ok(image.alt, title + ' preview needs alternative text');
    assert.ok(new URL(image.src).pathname.startsWith(`/home/${audience.toLowerCase()}/`), slug + ' uses its own audience artwork');
    assert.deepEqual(image.declared, image.actual, title + ' reserves the correct preview size');
    images.add(image.src);
    await page.screenshot({path:path.join(output, `${slug}-${width}.png`)});
    if (slug === 'finance-asset-value-security') {
      const review = '[data-finance-comparison]';
      const amounts = () => page.$eval(review, el => el.innerText.replace(/[\s,]/g, ''));
      await page.click(panel + ' button[aria-label="Compare"]:not(dialog button)');
      await page.waitForSelector(review, {visible:true});
      assert.match(await amounts(), /R272723.*R310000.*R37277above/i);
      await setVat(page, 'Include VAT in finance comparison', false, review);
      assert.match(await amounts(), /R237150\.43.*R269565\.22.*R32414\.79above/i);
      await page.keyboard.press('Escape');
      await page.waitForSelector(review, {hidden:true});
      await step(slug);
    }
    if (slug === 'insurance-cover-review') {
      const review = '[data-cover-review]';
      const amounts = () => page.$eval(review, el => el.innerText.replace(/[\s,]/g, ''));
      await page.click(panel + ' button[aria-label="Review cover"]:not(dialog button)');
      await page.waitForSelector(review, {visible:true});
      assert.equal(await page.$(review + ' footer'), null, 'Public demo offers no edit or document controls');
      assert.match(await amounts(), /R400000.*R450000.*R50000below/i);
      await page.$eval(review + ' img[alt="2023 Toyota Hilux Single Cab"]', img => img.decode());
      await page.screenshot({path:path.join(output, `${slug}-modal-${width}.png`)});
      await setVat(page, 'Include VAT in cover review', true, review);
      assert.match(await amounts(), /R460000.*R517500.*R57500below/i);
      await page.keyboard.press('Escape');
      await page.waitForSelector(review, {hidden:true});
      await step(slug);
    }
    if (index === 0) {
      await page.click(panel + ' button[aria-haspopup="dialog"]');
      const dialog = panel + ' dialog[open]';
      await page.waitForSelector(dialog, {visible:true});
      assert.equal(await page.$eval(dialog, el => el.getAttribute('aria-label')), title + ' preview');
      await wheel(dialog + ' img');
      await page.keyboard.press('ArrowDown');
      await step(slug);
      await page.keyboard.press('Escape');
      await page.waitForSelector(dialog, {hidden:true});
    }
    await clickLabel(tour[index + 1]?.[1] ?? 'Explore business packages');
  }
  assert.equal(images.size, tour.length, `Each ${audience} preview has its own image`);
  return previews;
}

async function checkServiceJourneys(page, width, controls) {
  const { href, step, wheel, clickLabel } = controls;
  const providers = '#choose-role a[aria-label="Service Providers"]';
  assert.equal(await href(providers), '#service-providers');
  await page.click(providers);
  await page.mouse.move(0, 0);
  await step('service-providers');
  const choices = await page.$$eval('#service-providers a[aria-label] h2', headings => headings.map(el => el.textContent.trim()));
  assert.deepEqual(choices, ['Accounting', 'Licensing', 'Finance', 'Insurance']);
  const artwork = await page.$$eval('#service-providers img', async images => {
    await Promise.all(images.map(img => img.decode()));
    return images.map(img => img.currentSrc);
  });
  assert.equal(new Set(artwork).size, choices.length, 'Each service has its own artwork');
  await page.screenshot({path:path.join(output, `service-providers-${width}.png`)});
  await wheel('#service-providers h1');
  await step('service-providers');
  const services = {
    Accounting: [
      ['accounting-shared-assets', 'Shared Assets'], ['accounting-purchases-classification', 'Purchases & Classification'],
      ['accounting-depreciation-book-value', 'Depreciation & Book Value'], ['accounting-asset-status-disposals', 'Asset Status & Disposals'],
      ['accounting-year-end-review', 'Year-End Review'],
    ],
    Licensing: [
      ['licensing-shared-assets', 'Shared Assets'], ['licensing-upcoming-renewals', 'Upcoming Renewals'],
      ['licensing-documents', 'Licence Documents'], ['licensing-updates', 'Licence Updates'],
    ],
    Finance: [
      ['finance-shared-assets', 'Shared Assets'], ['finance-asset-value-security', 'Asset Value & Security'],
      ['finance-agreements', 'Finance Agreements'], ['finance-balances-repayments', 'Balances & Repayments'],
      ['finance-shared-facilities', 'Shared Facilities'],
    ],
    Insurance: [
      ['insurance-shared-assets', 'Shared Assets'], ['insurance-cover-review', 'Cover Review'],
      ['insurance-policies-premiums', 'Policies & Premiums'], ['insurance-claims-history', 'Claims History'],
      ['insurance-renewals-reports', 'Renewals & Reports'],
    ],
  };
  for (const [audience, tour] of Object.entries(services)) {
    const prefix = audience.toLowerCase();
    const previews = await checkBusinessPreviews(page, width, controls, {
      audience, role: `#service-providers a[aria-label="${audience}"]`, tour,
    });
    await step(prefix + '-packages');
    await page.click('[data-business-option="free"]');
    await step(prefix + '-free');
    assert.equal(await href('[data-business-free]'), `/auth?accountType=business&offer=free&service=${prefix}#signup`);
    await clickLabel('Back');
    await step(prefix + '-packages');
    await page.click('[data-business-option="paid"]');
    await step(prefix + '-paid');
    assert.equal(await href('[data-business-signup]'), businessSignup('monthly',prefix));
    await clickLabel('Back');
    await step(prefix + '-packages');
    await clickLabel('Back');
    await step(tour.at(-1)[0]);
    await page.click(previews + `[href="#${tour[0][0]}"]`);
    await step(tour[0][0]);
    for (const [visited] of [...tour].reverse()) {
      await clickLabel('Back');
      await step(visited);
    }
    await clickLabel('Back');
    await step('service-providers');
  }
  await clickLabel('Back');
  await step('choose-role');
}

async function checkPackageContact(page, scope, context) {
  const trigger = scope + ' [data-contact-us] button[aria-expanded]';
  await page.waitForSelector(trigger, {visible:true});
  assert.equal(await page.$$eval('[data-contact-us] button[aria-expanded]', buttons =>
    buttons.filter(button => button.getBoundingClientRect().width > 0).length), 1, 'One visible package contact action');
  assert.equal(await page.$('[data-home-step] a[href="/contact-us"], [role="dialog"] a[href="/contact-us"]'), null);
  const location = page.url();
  await page.focus(trigger);
  await page.keyboard.press('Enter');
  const options = scope + ' [data-contact-us] a';
  await page.waitForSelector(options, {visible:true});
  const [chat, email] = await page.$$eval(options, links => links.map(a => a.href));
  const message = new URL(chat).searchParams.get('text');
  assert.match(message, context);
  assert.equal(new URL(email).searchParams.get('body'), message);
  await page.keyboard.press('Escape');
  await page.waitForSelector(options, {hidden:true});
  assert.ok(await page.$(trigger + ':focus'), 'Escape returns focus without closing the package or its help dialog');
  assert.equal(page.url(), location);
}

function businessSignup(period, service = '', hosting = 'none') {
  const offer = 'business-standard-' + period;
  return '/auth?accountType=business&offer=' + offer + (service ? '&service=' + service : '')
    + '&estimate=' + offer + '.self.self.' + hosting + '#signup';
}

async function checkDealerJourney(page, width, controls) {
  const { href, step, clickLabel } = controls;
  const previews = await checkBusinessPreviews(page, width, controls, {
    audience: 'Dealer', role: '#choose-role a[aria-label="Dealers & Suppliers"]',
    tour: [
      ['dealer-shared-assets', 'Shared Assets'], ['dealer-maintenance-workshop', 'Maintenance & Workshop'],
      ['dealer-parts-stocklists', 'Parts & Stocklists'], ['dealer-valuations-trade-ins', 'Valuations & Trade-ins'],
      ['dealer-marketplace', 'Marketplace'], ['dealer-adverts-showroom', 'Adverts & Showroom'],
    ],
  });
  await step('dealer-packages');
  const free = '/auth?accountType=business&offer=free#signup';
  const compactText = selector => page.$eval(selector, el => el.textContent.replace(/\s/g, ''));
  assert.match(await compactText('[data-business-option="free"]'), /FreeBusiness.*650/, 'Configured credit allowance');
  const paid = '[data-business-option="paid"]';
  assert.match(await compactText(paid), /PaidBusiness.*R220.*R2200/, 'Configured business prices');
  await page.screenshot({path:path.join(output, 'dealer-packages-' + width + '.png')});
  await page.click('[data-business-option="free"]');
  await step('dealer-free');
  assert.equal(await href('[data-business-free]'), free);
  assert.match(await compactText('[data-free-business]'), /650actioncredits/);
  await page.click('[data-business-compare]');
  await step('dealer-packages');
  await page.click(paid);
  await step('dealer-paid');
  assert.equal(await href('[data-business-signup]'), businessSignup('monthly'));
  await page.click('[data-business-help="billing"]');
  const annual = '[data-business-period="annual"]';
  await page.waitForSelector(annual, {visible:true});
  await page.click(annual);
  assert.match(await compactText(annual), /R2200.*R440/, 'Configured annual price and saving');
  await page.click('[data-business-apply]');
  await page.waitForSelector('[role="dialog"]', {hidden:true});
  assert.equal(await href('[data-business-signup]'), businessSignup('annual'));
  await checkPackageContact(page, 'body', /Paid Business.*yearly/i);
  await page.screenshot({path:path.join(output, 'dealer-paid-' + width + '.png')});
  for (const topic of ['included', 'setup', 'admin', 'fees']) {
    const trigger = '[data-business-help="' + topic + '"]';
    await page.click(trigger);
    await page.waitForSelector('[role="dialog"] [data-business-options="' + topic + '"]', {visible:true});
    await page.keyboard.press('Escape');
    await page.waitForSelector(trigger + ':focus');
    assert.equal(await href('[data-business-signup]'), businessSignup('annual'));
  }
  // Revisit the paid selection, then return to the audience chooser without crossing into the owner tour.
  await page.evaluate(() => history.back());
  await step('dealer-packages');
  await page.evaluate(() => history.forward());
  await step('dealer-paid');
  assert.equal(await href('[data-business-signup]'), businessSignup('annual'));
  await page.click('[data-business-help="hosting"]');
  await step('dealer-hosting');
  assert.equal(await page.$('[role="dialog"]'),null,'Hosting has its own page');
  const bands = await page.$$eval('[data-business="hosting"] [data-band]', cards => cards.map(card => card.textContent));
  assert.deepEqual(bands,['1–25 assets','26–100 assets','101–300 assets','301+ assets']);
  assert.ok(await page.$('[data-business-use-range]:disabled'));
  await page.click('[data-band="3"]');
  await checkPackageContact(page, 'body', /client hosting/i);
  await page.screenshot({path:path.join(output, 'dealer-hosting-' + width + '.png')});
  await page.click('[data-business-use-range]');
  await step('dealer-paid');
  assert.equal(await href('[data-business-signup]'), businessSignup('annual','','host-3'));
  await clickLabel('Back');
  await step('dealer-packages');
  await clickLabel('Back');
  await step('dealer-adverts-showroom');
  await page.click(previews + '[href="#dealer-shared-assets"]');
  await step('dealer-shared-assets');
  const visited = await page.$$eval(previews, links => links.map(link => link.hash.slice(1)));
  for (const slug of visited.reverse()) {
    await clickLabel('Back');
    await step(slug);
  }
  await clickLabel('Back');
  await step('choose-role');
}

async function checkShowcase(page, name, baseline) {
  const shortcuts = {
    Hilux: ['Asset Value', 'Fuel', 'Paperwork', 'Maintenance'],
    Shed: ['Asset Value', 'Insurance', 'Paperwork', 'Maintenance'],
    Laptop: ['Asset Value', 'Warranty', 'Paperwork', 'Costs'],
    Drill: ['Asset Value', 'Repairs', 'Paperwork', 'Costs'],
  };
  const selector = `[data-home-asset="${name.toLowerCase()}"]`;
  await page.waitForSelector(selector, {visible:true});
  const state = await page.$eval(selector, async hero => {
    const group = hero.querySelector('[role="group"]');
    const choices = [...group.querySelectorAll('button[aria-pressed]')];
    const buttons = [...hero.querySelectorAll('button[aria-expanded]')];
    // The outgoing artwork can still be fading out when selection changes.
    const images = [...hero.querySelectorAll('img')].filter(img => !img.closest('[aria-hidden="true"]'));
    await Promise.all(images.map(img => img.decode()));
    const bounds = el => {
      const {x, y, width, height} = el.getBoundingClientRect();
      return [x, y, width, height].map(Math.round);
    };
    return {
      choices: choices.map(button => button.ariaLabel),
      selected: choices.filter(button => button.getAttribute('aria-pressed') === 'true').map(button => button.ariaLabel),
      images: images.filter(img => !group.contains(img)).map(img => new URL(img.currentSrc).pathname.split('/').pop()),
      shortcuts: buttons.map(button => button.ariaLabel),
      below: choices.every(choice => buttons.every(button =>
        choice.getBoundingClientRect().top > button.getBoundingClientRect().bottom)),
      layout: [document.querySelector('#home-hero-title'), hero, group, ...buttons, ...choices].map(bounds),
    };
  });
  assert.deepEqual(state.choices, Object.keys(shortcuts));
  assert.deepEqual(state.selected, [name]);
  const file = name === 'Hilux' ? 'digital-hilux' : name.toLowerCase();
  assert.equal(state.images.length, 1);
  assert.ok([file + '.webp', file + '-800.webp'].includes(state.images[0]), `Main artwork matches ${name}`);
  assert.deepEqual(state.shortcuts, shortcuts[name]);
  assert.ok(state.below, 'Asset choices occupy a separate row beneath the shortcuts');
  if (baseline) assert.deepEqual(state.layout, baseline, `Switching to ${name} preserves heading, artwork frame and controls`);
  return state.layout;
}

const playShowcase = '[data-home-asset] button[aria-label="Play automatic rotation"]';
const pauseShowcase = '[data-home-asset] button[aria-label="Pause automatic rotation"]';

async function checkShowcaseRotation(page, layout) {
  const progress = '[data-home-asset] [data-rotation-progress]';
  const resume = async () => {
    await page.click(playShowcase);
    await page.waitForSelector(pauseShowcase, {visible:true});
    await page.mouse.move(0, 0);
    await page.$eval(pauseShowcase, el => el.blur());
  };
  await page.click(pauseShowcase);
  await page.waitForSelector(playShowcase, {visible:true});
  await resume();
  // Advance the browser's actual CSS clock. This exercises the same end events
  // as a complete pass without waiting six seconds per asset in CI.
  for (const name of ['Shed', 'Laptop', 'Drill', 'Hilux']) {
    await page.waitForFunction(selector => document.querySelector(selector)?.getAnimations()
      .some(a => a.playState === 'running'), {}, progress);
    const duration = await page.$eval(progress, el => {
      const clock = el.getAnimations().find(a => a.playState === 'running');
      clock.finish();
      return clock.effect.getTiming().duration;
    });
    assert.equal(duration, 6000, 'Each asset gets six seconds');
    await checkShowcase(page, name, layout);
  }
  await page.waitForSelector(playShowcase, {visible:true});
  await resume();
  await page.click('[data-home-asset] [role="group"] button[aria-label="Shed"]');
  await page.waitForSelector(playShowcase, {visible:true});
  await checkShowcase(page, 'Shed', layout);
  await page.click('[data-home-asset] [role="group"] button[aria-label="Hilux"]');
  await checkShowcase(page, 'Hilux', layout);
}

async function checkLandscapeShortcut(page, url) {
  const phone = {width:390,height:844,isMobile:true,hasTouch:true,deviceScaleFactor:2};
  await page.setViewport(phone);
  await page.goto(url + '/', {waitUntil:'networkidle2',timeout:120000});
  await page.waitForSelector('[data-mobile-landscape-entry]', {visible:true});
  await page.waitForSelector('[data-website-canvas][inert] [data-rotation-progress]');
  assert.equal(await page.$eval('[data-rotation-progress]', el => getComputedStyle(el).animationPlayState),
    'paused', 'The first asset waits while the visitor turns their phone');
  await page.setViewport({...phone,width:844,height:390,isLandscape:true});
  await page.waitForSelector('[data-mobile-landscape-entry]', {hidden:true});
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  const shortcut = '[data-phone-orientation="landscape"] [data-home-asset="hilux"] button[aria-label="Paperwork"]';
  await page.waitForSelector(shortcut, {visible:true});
  const contact = '[data-contact-us] button[aria-expanded]';
  await page.waitForSelector(contact, {visible:true});
  await page.tap(contact);
  await page.waitForSelector('[data-contact-us] a', {visible:true});
  assert.ok(await page.$$eval('[data-contact-us] a', links => links.length === 2 && links.every(link => {
    const r = link.getBoundingClientRect();
    return r.height >= 43 && r.width >= 43 && link.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  })), 'Both contact options have reachable touch targets in landscape');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-contact-us] a', {hidden:true});
  await page.tap(shortcut);
  // A tap on the middle of the panel misses a collision near its bottom edge.
  const link = '[data-home-asset] a[href="?tourAsset=hilux#owner-paperwork"]';
  await page.waitForSelector(link, {visible:true});
  const {x,y} = await page.$eval(link, el => {
    const label = [...el.querySelectorAll('span')].find(span => span.textContent.trim() === 'View Paperwork');
    const range = document.createRange();
    range.selectNodeContents(label.firstChild);
    const box = range.getBoundingClientRect();
    return {x:box.left + box.width / 2, y:box.top + box.height / 2};
  });
  await page.touchscreen.tap(x,y);
  await page.waitForSelector('[data-home-step="owner-paperwork"] [data-owner-tour]', {visible:true});
  await page.waitForFunction(() => document.querySelector('#owner-progress')?.textContent === 'Asset Owners · Toyota Hilux · 4 of 4');
  await page.waitForFunction(() => {
    const actions = document.querySelector('[data-owner-tour] [data-tour-panel]:last-child > :last-child');
    return actions && actions.getBoundingClientRect().bottom <= innerHeight - 14;
  }, {timeout:5000});
  await page.tap('[data-owner-tour] button[aria-haspopup="dialog"]');
  const viewer = '[data-owner-tour] dialog[open]';
  await page.waitForSelector(viewer, { visible: true });
  assert.ok(await page.$eval(viewer, dialog => [...dialog.firstElementChild.querySelectorAll('button')].every(button => {
    const rect = button.getBoundingClientRect();
    return rect.top >= 0 && rect.bottom <= innerHeight && rect.right <= innerWidth;
  })), 'The landscape preview keeps Zoom and Close on screen');
  await page.tap(viewer + ' button[data-modal-close]');
  await page.waitForSelector(viewer, {hidden:true});
  assert.equal(await page.$eval('[data-home-step]', el => el.dataset.homeStep), 'owner-paperwork');
  await page.setViewport(phone);
  await page.waitForSelector('[data-phone-orientation="portrait"] [data-owner-tour]');
  assert.equal(await page.$eval('[data-home-step]', el => getComputedStyle(el).zoom), '1',
    'The preview uses the same scale as the rest of the website');
  await page.waitForSelector('[data-home-step] nav[aria-label="Owner previews"]', {visible:true});
  // Back from the subscription selector loads this fragment in a fresh document.
  await page.goto(url + '/#choose-role', {waitUntil:'networkidle2',timeout:120000});
  await page.waitForSelector('[data-phone-orientation="portrait"] [data-home-step="choose-role"]');
  await page.waitForFunction(() => document.fonts.status === 'loaded');
  assert.equal(await page.$eval('[data-home-step]', el => el.dataset.homeStep), 'choose-role');
  await page.setViewport({...phone,width:844,height:390,isLandscape:true});
  await page.waitForSelector('[data-phone-orientation="landscape"] #choose-role');
  await page.tap('#choose-role a[aria-label="Dealers & Suppliers"]');
  await page.waitForSelector('[data-home-step="dealer-shared-assets"]');
  await page.tap('[data-dealer-tour] button::-p-text(View subscriptions)');
  await page.waitForSelector('[data-business-option="paid"]', {visible:true});
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.ok(await page.$$eval('[data-journey-navigation] :is(a,button)', controls =>
    controls.length === 2 && controls.every(control => {
      const rect = control.getBoundingClientRect();
      return control.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
    })), 'Home and Back stay reachable after business prices load');
  await page.tap('[data-journey-navigation] button');
  await page.waitForSelector('[data-home-step="dealer-shared-assets"]');
  await page.setViewport(phone);
  await page.emulateMediaFeatures([]);
  console.log('PASS phone prompt, landscape Paperwork link and shared preview layout');
}

async function checkHomeJourney(page, width) {
  const previews = 'nav[aria-label="Owner previews"] a';
  const progress = () => page.$eval('#owner-progress', el => el.textContent.trim());
  const clickLabel = async label => {
    const target = await page.waitForFunction(text =>
      [...document.querySelectorAll('[data-home-step] :is(a,button)')]
        .find(el => el.offsetWidth && !el.closest('nav') && (el.textContent.trim().startsWith(text) || el.dataset.tooltip === text)), {}, label);
    await target.asElement().click();
    await target.dispose();
  };
  const step = async key => {
    const selector = `[data-home-step="${key}"]`;
    await page.waitForSelector(selector, {visible:true});
    // The Home transition can finish before PackageOffers has fetched the plans,
    // especially with reduced motion. Wait for both choices on this exact slide.
    if (key.endsWith('-packages') && key !== 'owner-packages') {
      for (const option of ['free', 'paid']) {
        await page.waitForSelector(`${selector} [data-business-option="${option}"]`, {visible:true});
      }
    }
    await page.$eval(selector, async stage => {
      await Promise.allSettled(stage.getAnimations({subtree:true})
        .filter(a => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity
          && !a.effect?.target?.matches('[data-rotation-progress]')).map(a => a.finished));
    });
    assert.equal(new URL(page.url()).hash, key === 'welcome' ? '' : '#' + key);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      `${key} at ${width}px should fit the canvas`);
    assert.ok(await page.$eval(selector, stage => {
      const link = [...stage.querySelectorAll('[data-tour-panel] button')].find(b => b.textContent === 'View subscriptions');
      if (!link) return true;
      const next = link.previousElementSibling.getBoundingClientRect();
      const view = link.getBoundingClientRect();
      return view.left > next.right && view.top < next.bottom && view.bottom > next.top && view.right <= innerWidth;
    }), `${key} at ${width}px keeps View subscriptions beside the next step`);
  };
  const href = async selector => {
    await page.waitForSelector(selector, {visible:true});
    return page.$eval(selector, el => el.getAttribute('href'));
  };
  const wheel = async (selector, ticks = 1) => {
    await page.hover(selector);
    for (let i = 0; i < ticks; i++) await page.mouse.wheel({deltaY:120});
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  };
  const keyStep = async (key, expected) => {
    await page.waitForSelector('[data-home-step] h1:focus');
    await page.keyboard.press(key);
    await step(expected);
  };
  const explore = '[data-home-step="welcome"] a[href="#choose-role"]';
  await page.mouse.move(0, 0);
  await page.waitForSelector(explore, {visible:true});
  assert.equal(await page.$eval(explore, link => getComputedStyle(link, '::after').animationName),
    'none', 'Explore atASSET stays still while the assets rotate');
  if (width === 430) {
    await page.waitForSelector(playShowcase, {visible:true});
    await checkShowcase(page, 'Hilux');
    await page.emulateMediaFeatures([]);
  }
  await step('welcome');
  const actions = await page.$$eval('[data-home-step="welcome"] section > div:first-child a', links =>
    links.map(link => {
      const {x, width, height} = link.getBoundingClientRect();
      return {href: link.getAttribute('href'), centre: x + width / 2, width, height};
    }));
  assert.deepEqual(actions.map(a => a.href), ['#choose-role', '/valuation', '/pricing']);
  const [exploreAction, valueAction, subscriptions] = actions;
  assert.ok(exploreAction.centre < valueAction.centre &&
    Math.abs(exploreAction.width - valueAction.width) < 1 && exploreAction.height === valueAction.height,
    'Explore comes first with two equally sized actions');
  assert.ok(Math.abs((exploreAction.centre + valueAction.centre) / 2 - subscriptions.centre) < 1,
    'Subscriptions stays centred under both actions');
  if (width === 1920) {
    const hero = '[data-home-step="welcome"]';
    const value = hero + ' button[aria-label="Asset Value"]';
    await page.waitForSelector(pauseShowcase, {visible:true});
    const layout = await checkShowcase(page, 'Hilux');
    await checkShowcaseRotation(page, layout);
    await page.hover(value);
    await page.waitForSelector(value + '[aria-expanded="true"]');
    await page.keyboard.press('Escape');
    await page.waitForSelector(value + '[aria-expanded="false"]');
    await page.hover(hero + ' h1');
    const visitShortcut = async (icon, title, slug) => {
      const button = `${hero} button[aria-label="${icon}"]`;
      const link = `${hero} [data-home-asset] a[aria-label$="${title}"]`;
      await page.hover(button);
      await page.waitForSelector(button + '[aria-expanded="true"]');
      const asset = await page.$eval('[data-home-asset]', el => el.dataset.homeAsset);
      assert.equal(await href(link), '?tourAsset=' + asset + '#' + slug);
      await step('welcome');
      if (icon === 'Warranty' || icon === 'Repairs') {
        const {label, detail, gap} = await page.$eval(link, el => {
          const badge = el.previousElementSibling.firstElementChild.getBoundingClientRect();
          const value = el.querySelector('b');
          return {label:el.ariaLabel, detail:value.parentElement.textContent,
            gap:badge.left - value.getBoundingClientRect().right};
        });
        assert.ok(gap >= 16, icon + ' detail clears the icon');
        if (icon === 'Warranty') {
          assert.equal(label, 'View in Asset Register');
          assert.equal(detail, 'Expires in 8 months');
        }
      }
      // Move through the expanded card instead of jumping directly to the link.
      const {x, y} = await page.$eval(link, el => {
        const rect = el.getBoundingClientRect();
        return {x: rect.left + rect.width / 2, y: rect.top + rect.height / 2};
      });
      await page.mouse.move(x, y, {steps: 8});
      assert.deepEqual(await page.$$eval(hero + ' button[aria-expanded="true"]',
        buttons => buttons.map(el => el.getAttribute('aria-label'))), [icon]);
      await page.mouse.click(x, y);
      await step(slug);
      assert.equal(await page.$eval('[data-owner-tour] h1', el => el.textContent.trim()), title);
      const [name, ...order] = {
        hilux: ['Toyota Hilux', 'Asset Values', 'Fuel Management', 'Maintenance', 'Paperwork'],
        shed: ['Steel Shed', 'Asset Register', 'Asset Values', 'Maintenance', 'Paperwork'],
        laptop: ['Laptop', 'Asset Register', 'Asset Values', 'Costs & Budgets', 'Paperwork'],
        drill: ['Cordless Drill', 'Asset Values', 'Costs & Budgets', 'Maintenance', 'Paperwork'],
      }[asset];
      assert.deepEqual(await page.$$eval(previews, links => links.map(a => a.ariaLabel)), order);
      assert.equal(await progress(), `Asset Owners · ${name} · ${order.indexOf(title) + 1} of 4`);
      assert.equal(await page.$eval(previews + '[aria-current]', a => a.ariaLabel), title);
      if (asset !== 'hilux') assert.ok(await page.$(`button [data-asset-example="${asset}"]`));
      if (asset === 'laptop' && icon === 'Costs') {
        const record = 'button [data-asset-example="laptop"]';
        assert.match(await page.$eval(record, el => el.ariaLabel), /Battery replacement R1 250/);
        // Visit Costs twice with different origins. Reloading Packages must
        // preserve both entries, even after switching into the full tour.
        await page.click(previews + '[href="#owner-asset-values"]');
        await step('owner-asset-values');
        await clickLabel('Costs & Budgets');
        await step(slug);
        await clickLabel('View subscriptions');
        await step('owner-packages');
        await page.reload({waitUntil:'domcontentloaded'});
        await step('owner-packages');
        await clickLabel('Back to Costs & Budgets');
        await step(slug);
        await page.evaluate(() => history.forward());
        await step('owner-packages');
        await page.evaluate(() => history.back());
        await step(slug);
        await clickLabel('Paperwork');
        await step('owner-paperwork');
        assert.equal(await progress(), 'Asset Owners · Laptop · 4 of 4');
        assert.match(await page.$eval(record, el => el.ariaLabel), /Purchase invoice saved.*Warranty expires in 8 months/);
        await clickLabel('Full owner tour');
        await step('owner-asset-register');
        assert.equal(await progress(), 'Asset Owners · 1 of 9');
        assert.equal(await page.$(record), null);
        await clickLabel('Back to Paperwork');
        await step('owner-paperwork');
        await clickLabel('Back to Costs & Budgets');
        await step(slug);
        await clickLabel('Back to Asset Values');
        await step('owner-asset-values');
        await clickLabel('Back to Costs & Budgets');
        await step(slug);
      }
      if (icon === 'Repairs') {
        assert.match(await page.$eval('[data-owner-tour] button [data-asset-example="drill"]',
          el => el.getAttribute('aria-label')), /Chuck replaced/);
      }
      if (icon === 'Warranty') {
        await page.reload({waitUntil:'domcontentloaded'});
        await step(slug);
        await page.evaluate(() => history.back());
        await step('welcome');
        assert.ok(await page.$('[data-home-asset="laptop"]'));
        await page.evaluate(() => history.forward());
        await step(slug);
      }
      await clickLabel('Back to ' + name);
      await step('welcome');
      assert.ok(await page.$(`[data-home-asset="${asset}"]`));
      await page.waitForSelector(playShowcase, {visible:true});
    };
    await visitShortcut('Asset Value', 'Asset Values', 'owner-asset-values');
    await visitShortcut('Paperwork', 'Paperwork', 'owner-paperwork');
    await visitShortcut('Maintenance', 'Maintenance', 'owner-maintenance');
    // Exercise the remaining shortcuts with reduced motion.
    await page.emulateMediaFeatures([{name:'prefers-reduced-motion', value:'reduce'}]);
    await visitShortcut('Fuel', 'Fuel Management', 'owner-fuel');
    const choose = async name => {
      await page.click(`${hero} [role="group"] button[aria-label="${name}"]`);
      await checkShowcase(page, name, layout);
    };
    await choose('Shed');
    await visitShortcut('Asset Value', 'Asset Values', 'owner-asset-values');
    await visitShortcut('Insurance', 'Paperwork', 'owner-paperwork');
    await visitShortcut('Paperwork', 'Asset Register', 'owner-asset-register');
    await visitShortcut('Maintenance', 'Maintenance', 'owner-maintenance');
    await choose('Laptop');
    await visitShortcut('Warranty', 'Asset Register', 'owner-asset-register');
    await visitShortcut('Asset Value', 'Asset Values', 'owner-asset-values');
    await visitShortcut('Costs', 'Costs & Budgets', 'owner-costs-budgets');
    await visitShortcut('Paperwork', 'Paperwork', 'owner-paperwork');
    await checkShowcase(page, 'Laptop', layout);
    await choose('Drill');
    await visitShortcut('Asset Value', 'Asset Values', 'owner-asset-values');
    await visitShortcut('Costs', 'Costs & Budgets', 'owner-costs-budgets');
    await visitShortcut('Repairs', 'Maintenance', 'owner-maintenance');
    await visitShortcut('Paperwork', 'Paperwork', 'owner-paperwork');
    await checkShowcase(page, 'Drill', layout);
    await choose('Hilux');
    await page.emulateMediaFeatures([]);
  }
  await wheel('[data-home-step] h1');
  await step('choose-role');
  await keyStep('PageUp', 'welcome');
  await clickLabel('Explore atASSET');
  await step('choose-role');
  if (width === 1920) {
    const guide = '#choose-role [data-quick-guide]';
    assert.equal(await page.$eval(guide, el => el.open), false);
    assert.equal(await href('#choose-role [data-role-resources] > a'), '/pricing?from=explore');
    await page.click(guide + ' > summary');
    assert.ok(await page.$eval(guide, el => {
      const canvas = el.closest('[data-website-canvas]').getBoundingClientRect();
      const title = el.querySelector('h2').getBoundingClientRect();
      return Math.abs(title.width - .86 * canvas.width) < 2 &&
        Math.abs(title.left + title.right - canvas.left - canvas.right) < 2;
    }), 'The expanded Quick guide uses the original centred width');
    await page.click(guide + ' details > summary');
    await page.click(guide + ' [data-guide-step="owner-asset-register"] a');
    await step('owner-asset-register');
    await clickLabel('Back');
    await step('choose-role');
    assert.equal(await page.$eval(guide, el => el.open), false);
    await page.click('[data-journey-navigation] a[aria-label="Home"]');
    await step('welcome');
    await clickLabel('Explore atASSET');
    await step('choose-role');
    // Exercise the immediate history return before moving to any other preview.
    // A programmatic click can scroll Back into view and conceal an overlap.
    for (const [role, first] of [['Asset Owners', 'owner-asset-register'], ['Dealers & Suppliers', 'dealer-shared-assets']]) {
      await page.click(`#choose-role a[aria-label="${role}"]`);
      await step(first);
      await clickLabel('Back');
      await step('choose-role');
      const reachable = await page.evaluate(() => {
        const header = document.querySelector('header').getBoundingClientRect();
        const back = document.querySelector('[data-home-step] [data-journey-navigation] button');
        const rect = back.getBoundingClientRect();
        const title = document.querySelector('#choose-role h1').getBoundingClientRect();
        const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
        return rect.top >= header.bottom - 1 && title.top >= header.bottom - 1 && back.contains(hit);
      });
      assert.ok(reachable, `Back from ${role} leaves the heading and Back control below the header`);
    }
    await clickLabel('Back');
    await step('welcome');
    await clickLabel('Explore atASSET');
    await step('choose-role');
  }
  // Scrolling past a branch must never pick a role for the visitor.
  await wheel('#choose-role h1');
  await step('choose-role');
  assert.equal(await page.$eval('[data-home-step] h1', el => el.textContent.trim()), 'Explore atASSET');
  const cards = await page.$$eval('#choose-role a[aria-label]', links => links.map(link => {
    const {width, height} = link.getBoundingClientRect();
    const title = link.querySelector('h2').getBoundingClientRect().top;
    const description = link.querySelector('p').getBoundingClientRect().top;
    return {width, height, title, description};
  }));
  assert.equal(cards.length, 3);
  for (const key of ['width', 'height', 'title', 'description']) {
    assert.ok(cards.every(card => Math.abs(card[key] - cards[0][key]) < 1), `Explore cards align on ${key}`);
  }
  const controls = { clickLabel, step, href, wheel, keyStep };
  await checkServiceJourneys(page, width, controls);
  await checkDealerJourney(page, width, controls);
  await clickLabel('Asset Owners');
  const tour = [
    ['asset-register', 'Asset Register'], ['asset-values', 'Asset Values'],
    ['asset-sharing', 'Asset Sharing'], ['costs-budgets', 'Costs & Budgets'],
    ['fuel', 'Fuel Management'], ['maintenance', 'Maintenance'], ['paperwork', 'Paperwork'],
    ['integrations', 'Integrations'], ['artificial-intelligence', 'Artificial Intelligence'],
  ];
  await step('owner-asset-register');
  assert.deepEqual(await page.$$eval(previews, links => links.map(link => [link.hash, link.getAttribute('aria-label')])),
    tour.map(([slug, title]) => ['#owner-' + slug, title]));
  await page.click(previews + '[href="#owner-maintenance"]');
  await step('owner-maintenance');
  await clickLabel('Back to Asset Register');
  await step('owner-asset-register');
  await page.evaluate(() => history.forward());
  await step('owner-maintenance');
  await page.evaluate(() => history.back());
  await step('owner-asset-register');
  // Dragging the document scrollbar can skip previews within the selected branch.
  const fuelIndex = tour.findIndex(([slug]) => slug === 'fuel');
  await page.evaluate(index => window.scrollTo({top: innerHeight * (index + .1), behavior: 'instant'}), fuelIndex);
  await step('owner-fuel');
  await page.evaluate(() => window.scrollTo({top: 0, behavior: 'instant'}));
  await step('owner-asset-register');
  await keyStep('ArrowDown', 'owner-asset-values');
  await keyStep('ArrowUp', 'owner-asset-register');
  await wheel('[data-owner-tour] h1', 5);
  await step('owner-asset-values');
  await keyStep('ArrowUp', 'owner-asset-register');
  for (const [index, [slug, title]] of tour.entries()) {
    await step('owner-' + slug);
    assert.equal(await progress(), `Asset Owners · ${index + 1} of ${tour.length}`);
    assert.equal(await page.$$eval('[data-owner-tour] button', buttons =>
      buttons.filter(button => button.textContent.trim() === 'View subscriptions').length), index === tour.length - 1 ? 0 : 1);
    assert.deepEqual(await page.$$eval(previews + '[aria-current="step"]', links => links.map(link => link.hash)),
      ['#owner-' + slug]);
    await page.waitForSelector('[data-owner-tour] img', {visible:true});
    if (width === 1920 && slug === 'asset-values') {
      assert.ok(await page.evaluate(() => {
        const rect = selector => document.querySelector(selector).getBoundingClientRect();
        const home = rect('[data-journey-navigation] a');
        const logo = rect('header a[aria-label="Go to atASSET home"] img');
        const preview = rect('[data-owner-tour] button[aria-haspopup="dialog"]');
        return Math.abs(home.left - logo.left) < 2 && preview.top - home.bottom >= 24;
      }), 'Home aligns with the logo and leaves space above the preview');
    }
    assert.equal(await page.$eval('[data-owner-tour] h1', el => el.textContent.trim()), title);
    assert.equal(await page.$$eval('[data-owner-tour] li', items => items.filter(item => item.textContent.trim()).length), 3,
      title + ' has three benefits');
    await page.$eval('[data-owner-tour] img', img => img.decode());
    await page.screenshot({path:path.join(output, `owner-${slug}-${width}.png`)});
    if (['asset-register', 'asset-sharing', 'artificial-intelligence'].includes(slug)) {
      await page.click('[data-owner-tour] button[aria-haspopup="dialog"]');
      await page.waitForSelector('[data-owner-tour] dialog[open]', {visible:true});
      assert.equal(await page.$eval('[data-owner-tour] dialog[open]', el => el.getAttribute('aria-label')), title + ' preview');
      await wheel('[data-owner-tour] dialog[open] img');
      await page.keyboard.press('ArrowDown');
      await step('owner-' + slug);
      assert.ok(await page.$('[data-owner-tour] dialog[open]'));
      await page.keyboard.press('Escape');
      await page.waitForSelector('[data-owner-tour] dialog[open]', {hidden:true});
      await step('owner-' + slug);
    }
    await clickLabel(tour[index + 1]?.[1] ?? 'Explore owner packages');
  }
  await step('owner-packages');
  await page.waitForFunction(() => document.querySelector('[data-owner-trial]')?.textContent.includes('21'));
  assert.equal(await href('[data-owner-trial]'), '/auth?accountType=owner&offer=free#signup');
  const selectAnnual = async () => {
    await page.click('[data-owner-help="billing"]');
    await page.waitForSelector('[data-owner-period="annual"]', {visible:true});
    await page.click('[data-owner-period="annual"]');
    const offer = await page.$eval('[data-owner-period="annual"]', el => el.textContent.replace(/\s/g, ''));
    await page.click('[data-owner-apply]');
    await page.waitForSelector('[data-owner-options]', {hidden:true});
    return offer;
  };
  const changeGrowthToProfessional = async () => {
    const recurringCosts = () => page.$eval('[data-owner-total]', el => el.innerText.replace(/\s+/g, ' ').trim());
    for (const [topic, label] of [['setup', 'Arrange an on-site visit'], ['admin', 'Up to 5 hours']]) {
      await page.click(`[data-owner-help="${topic}"]`);
      await page.waitForSelector(`[data-owner-options="${topic}"]`, {visible:true});
      await page.click(`[data-owner-options] button[aria-pressed]::-p-text(${label})`);
      await page.click('[data-owner-apply]');
      await page.waitForSelector('[data-owner-options]', {hidden:true});
    }
    assert.match(await href('[data-owner-signup]'), /estimate=owner-band-2-annual\.visit\.5\.none#signup$/);
    assert.equal(await recurringCosts(), 'Recurring costs R2 500 / year + R899 / month',
      'The configured software price and admin retainer exclude the on-site visit');
    await clickLabel('Change asset range');
    await step('owner-packages');
    await page.click('[data-owner-range="2"]');
    await step('owner-professional');
    assert.equal(await href('[data-owner-signup]'),
      '/auth?accountType=owner&offer=owner-band-3-annual&estimate=owner-band-3-annual.visit.5.none#signup',
      'Changing the range keeps billing and help choices on the new software offer');
    assert.deepEqual(await page.$$eval('[data-owner-help]', nodes => nodes.map(el => el.textContent)),
      ['Yearly', 'On-site visit', 'Up to 5 hours']);
    assert.match(await page.$eval('[data-home-step="owner-professional"]', el => el.textContent), /R3\s?999 \/ year.*Save R789 a year/);
    assert.equal(await recurringCosts(), 'Recurring costs R3 999 / year + R899 / month',
      'Changing the range updates the yearly cost without changing the monthly retainer');
    await checkPackageContact(page, 'body', /Professional.*101–300.*yearly/i);
  };
  for (const [i, name] of ['essentials', 'growth', 'professional', 'enterprise'].entries()) {
    await page.waitForSelector(`[data-owner-range="${i}"]`, {visible:true});
    await page.click(`[data-owner-range="${i}"]`);
    await step('owner-' + name);
    if (name === 'enterprise') {
      assert.equal(await page.$('[data-owner-signup]'), null);
      await page.type('[aria-label="Exact number of active assets"]','412');
      await page.click('[data-owner-quote]');
      await page.waitForSelector('[data-owner-options="quote"]',{visible:true});
      assert.equal(await page.$('[role="dialog"] [data-contact-us]'), null, 'The exact-count quote already includes a contact action');
      assert.match(await page.$eval('[data-owner-options] a', el => decodeURIComponent(el.href)), /412 active assets/);
      await page.keyboard.press('Escape');
      await page.waitForSelector('[data-owner-options]',{hidden:true});
      await step('owner-enterprise');
      assert.ok(await page.evaluate(() => {
        const header = document.querySelector('header').getBoundingClientRect();
        const back = document.querySelector('[data-home-step] [data-journey-navigation] button').getBoundingClientRect();
        return back.top >= header.bottom - 1 && back.bottom <= innerHeight;
      }), 'Back from a quote keeps the package navigation visible');
    } else {
      const signup = period => {
        const key = `owner-band-${i + 1}-${period}`;
        return `/auth?accountType=owner&offer=${key}&estimate=${key}.self.self.none#signup`;
      };
      assert.equal(await href('[data-owner-signup]'), signup('monthly'));
      assert.equal(await page.$('[data-owner-trial], [data-owner-total]'), null, 'No duplicate trial or total on a self-service package');
      const offer = await selectAnnual();
      assert.equal(await href('[data-owner-signup]'), signup('annual'));
      if (name === 'growth') {
        assert.match(offer, /R2500.*R500/, 'Configured yearly price and saving');
        await checkPackageContact(page, 'body', /Growth.*26–100.*yearly/i);
        for (const topic of ['setup', 'admin']) {
          await page.click(`[data-owner-help="${topic}"]`);
          const close = '[aria-label="Close package options"]';
          await page.waitForSelector(close, {visible:true});
          assert.equal(await page.$('[role="dialog"] [data-contact-us]'), null, 'Help choices have no extra contact button');
          await page.click(close);
          await page.waitForSelector(close, {hidden:true});
          assert.equal(await href('[data-owner-signup]'), signup('annual'));
        }
        // Revisit this package through browser history, then change just its range.
        await page.evaluate(() => history.back());
        await step('owner-packages');
        await page.evaluate(() => history.forward());
        await step('owner-growth');
        assert.equal(await href('[data-owner-signup]'), signup('annual'));
        assert.equal(await page.$eval('[data-owner-help="billing"]', el => el.textContent), 'Yearly');
        await changeGrowthToProfessional();
      }
    }
    if (i % 2) await clickLabel('Change asset range');
    else await page.evaluate(() => history.back());
    await step('owner-packages');
    if (name === 'growth') {
      // Start a fresh journey. Professional must now open on monthly self-service.
      await clickLabel('Back to Artificial Intelligence');
      await step('owner-artificial-intelligence');
      await clickLabel('Explore owner packages');
      await step('owner-packages');
    }
  }
  // A direct package link has no preceding range picker in its history.
  const direct = new URL('/#owner-growth', page.url()).href;
  await page.goto('about:blank');
  await page.goto(direct, {waitUntil:'domcontentloaded'});
  await step('owner-growth');
  assert.match(await href('[data-owner-signup]'), /estimate=owner-band-2-monthly\.self\.self\.none#signup$/);
  await selectAnnual();
  await changeGrowthToProfessional();
}

async function check(browser, url) {
  const page = await browser.newPage();
  const errors=[]; page.on('pageerror', e=>{errors.push(e.message);console.error('Browser error',page.url(),e.stack)});
  await page.setRequestInterception(true);
  let offers = homeOffers;
  let signedIn=false;
  page.on('request', request=>{
    const target=new URL(request.url());
    if (target.pathname === '/api/asset-register/import') {
      const payload = JSON.parse(request.postData());
      return request.respond({status:200, contentType:'application/json', body:JSON.stringify({
        checks: payload.rows.map(() => ({skip:''})), token:'fixture-preview', metered:false, hosting:''
      })});
    }
    if (target.pathname === '/api/parts-network' && target.searchParams.get('view') === 'inbox') {
      return request.respond({status:200, contentType:'application/json', body:JSON.stringify({
        ok:true, shared:[], invitations:[], enquiries:[]
      })});
    }
    if (target.pathname === '/api/billing/plans') {
      const body = new URL(page.url()).pathname === '/' ? offers : {billingHeld:true, plans:[]};
      return request.respond({status:200, contentType:'application/json', body:JSON.stringify(body)});
    }
    if(target.pathname.startsWith('/api/')) {
      const body = target.pathname==='/api/me' ? {ok:true,signedIn,user:signedIn?user:null} : target.pathname==='/api/account-profile' ? {ok:true,profile} : {ok:true,register:{id:'canvas-register',name:'Test farm',businessName:'Test farm',assetCount:0},items:[],assets:[],groups:[],registers:[{id:'canvas-register',name:'Test farm',businessName:'Test farm',assetCount:0}],notifications:[],listings:[],storages:[],recentEvents:[],recentFuelSlips:[],requests:[],budgets:[],scanPin:{enabled:false,hasPin:false,updatedAtIso:null},enabled:false,hasPin:false};
      return request.respond({status:200,contentType:'application/json',body:JSON.stringify(body)});
    }
    // Marketing videos are irrelevant to layout and intentionally not downloaded for CI.
    if(request.resourceType()==='media') return request.abort();
    return request.continue();
  });
  await page.evaluateOnNewDocument(()=>{
    // Switching to touch emulation reloads the initial blank tab before the first visit.
    if (location.href === 'about:blank') return;
    // CDP's setViewport does not change outerWidth. Supply the browser window
    // width explicitly; browser zoom is tested separately with this held fixed.
    Object.defineProperty(window,'outerWidth',{configurable:true,get:()=>Number(sessionStorage.getItem('canvas-test-unzoomed-width'))||innerWidth});
    localStorage.setItem('aim4price.website-canvas.v2.intro','seen');
  });
  const reports=[];
  async function visit(route,width=1440,height=900) {
    await page.setViewport({width,height,deviceScaleFactor:1,isMobile:false,hasTouch:false});
    await page.goto(url+route,{waitUntil:'networkidle2',timeout:120000});
    await page.evaluate(async()=>{await document.fonts.ready;sessionStorage.removeItem('canvas-test-unzoomed-width')});
    await page.waitForSelector('[data-website-canvas]');
    await page.waitForSelector('[data-site-workspace-zoom-controls]');
    await page.evaluate(()=>{
      [...document.querySelectorAll('button')].find(e=>e.textContent.trim()==='Pause animation')?.click();
      window.scrollTo({left:0,top:0,behavior:'instant'});
    });
    await delay(150);
  }
  async function headerDimensions() {
    const headers = await page.$$eval('header:has([data-header-nav-viewport])', nodes =>
      nodes.map(header => [header, header.firstElementChild, header.querySelector('img'),
        header.querySelector('[data-site-workspace-zoom-controls]'), header.querySelector('nav'),
        header.firstElementChild.lastElementChild].map(el => [el.offsetWidth, el.offsetHeight])));
    assert.equal(headers.length, 1, 'One website header');
    assert.ok(headers[0][0][1] >= 92, 'Original homepage header height');
    return headers[0];
  }
  async function compareSubscriptionHeader() {
    const home = await headerDimensions();
    await visit('/canvas-validation?page=pricing', 1366, 768);
    await page.waitForSelector('[data-subscriptions] section[aria-label="Choose your account"] > button');
    assert.deepEqual(await headerDimensions(), home, 'Subscriptions keeps the homepage header and controls');
    assert.ok((await geometry()).headerFits, 'Subscriptions header controls do not overlap');
    const choices = '[data-subscriptions] section[aria-label="Choose your account"] > button';
    for (const screen of ['Subscriptions', 'Business Packages']) {
      await page.waitForFunction(title => document.querySelector('[data-subscriptions] h1')?.textContent === title, {}, screen);
      assert.equal(await page.$$eval(choices, cards =>
        cards.filter(card => card.getBoundingClientRect().bottom <= innerHeight + 1).length), 2,
        screen + ' shows both choices below the standard header');
      assert.ok(await page.$$eval('[data-journey-navigation] :is(a,button)', controls =>
        controls.length === 2 && controls.every(control => {
          const rect = control.getBoundingClientRect();
          return control.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
        })), screen + ' keeps Home and Back reachable');
      if (screen === 'Subscriptions') await page.click(choices + ':last-child');
    }
  }
  async function assertHeroFitsViewport() {
    const result = await page.evaluate(() => {
      const canvas = document.querySelector('[data-website-canvas]');
      const hero = canvas?.querySelector('[class*="storyHeroGrid"]');
      if (!hero) return null;
      const scale = Number(canvas.dataset.websiteScale);
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      return { actual: hero.getBoundingClientRect().height / scale,
        expected: Math.min(900, innerHeight / scale) - 5.75 * rem };
    });
    if (result) assert.ok(Math.abs(result.actual - result.expected) < 2,
      `story hero must fit the visible viewport: ${result.actual} vs ${result.expected}`);
  }
  async function geometry() {
    return page.evaluate(()=>{
      const canvas=document.querySelector('[data-website-canvas]'), scale=Number(canvas.dataset.websiteScale), origin=canvas.getBoundingClientRect();
      const selectors=['header:has(a[aria-label="Go to atASSET home"]) > div','header nav','header a[aria-label]' ,'h1','[class*="storyHeroGrid"]','[class*="summaryTrack"]','[class*="summaryCard"]','[class*="toolbar"]','footer'];
      const items=[];
      for(const selector of selectors) for(const element of [...canvas.querySelectorAll(selector)].slice(0,12)) {
        const r=element.getBoundingClientRect(),s=getComputedStyle(element);if(!r.width||!r.height)continue;
        items.push({selector,text:element.tagName,className:element.className, rounding:Math.max(2, [...element.querySelectorAll('*')].filter(child=>parseFloat(getComputedStyle(child).borderLeftWidth)>0).length*2), width:r.width/scale,height:r.height/scale,font:parseFloat(s.fontSize),display:s.display});
      }
      const header=canvas.querySelector('header:has(a[aria-label="Go to atASSET home"])'),nav=header?.querySelector('nav'),actions=header?.firstElementChild?.lastElementChild,plus=header?.querySelector('[aria-label="Zoom in"]');
      const zoomHost=header?.querySelector('[data-website-zoom-host]'),brand=header?.querySelector('a[aria-label="Go to atASSET home"]');
      const headerFits=!nav||!actions||!plus||(!!zoomHost&&!!brand&&brand.getBoundingClientRect().right<=zoomHost.getBoundingClientRect().left+1&&zoomHost.getBoundingClientRect().right<=nav.getBoundingClientRect().left+1&&nav.getBoundingClientRect().right<=actions.getBoundingClientRect().left+1&&actions.getBoundingClientRect().right<=origin.right+1);
      return {headerFits,scale,width:origin.width/scale,scroll:document.documentElement.scrollWidth,viewport:innerWidth,items};
    });
  }
  await checkLandscapeShortcut(page, url);
  await visit('/', 1366, 768);
  await compareSubscriptionHeader();
  // At 106% on a short laptop, clicking Play used to open Contact us.
  await visit('/', 1366, 650);
  await page.click('[aria-label="Zoom in"]');
  await page.waitForSelector('#website-zoom-slider', {visible:true});
  await page.$eval('#website-zoom-slider', input => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '106');
    input.dispatchEvent(new Event('input', {bubbles:true}));
  });
  await page.waitForSelector('[data-website-scale="1.06"]');
  await page.click('[aria-label="Close page size"]');
  await page.waitForFunction(() => ['[data-contact-us] button', '[data-home-asset] button[aria-label="Drill"]', '[data-rotation-control]']
    .every(selector => {
      const button = document.querySelector(selector);
      if (!button) return false;
      const r = button.getBoundingClientRect();
      return button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }), {timeout:5000});
  // At 106% a few pixels of empty canvas can fall outside the browser.
  // All controls still fit, so wheel and keyboard navigation should work.
  await page.setViewport({width:1522,height:696,deviceScaleFactor:1.25});
  await page.waitForSelector('[data-website-scale="1.06"] [data-scroll-track]');
  await page.hover('[data-home-step="welcome"] h1');
  await page.mouse.wheel({deltaY:120});
  await page.waitForSelector('[data-home-step="choose-role"] h1:focus');
  await page.keyboard.press('PageUp');
  await page.waitForSelector('[data-home-step="welcome"] h1:focus');
  await page.click('a[href="#choose-role"]');
  await page.waitForSelector('#choose-role a[aria-label="Dealers & Suppliers"]');
  await page.click('#choose-role a[aria-label="Dealers & Suppliers"]');
  await page.waitForSelector('[data-scroll-track] [data-dealer-tour="shared-assets"]');
  await page.hover('[data-dealer-tour] h1');
  await page.mouse.wheel({deltaY:120});
  await page.waitForSelector('[data-home-step="dealer-maintenance-workshop"] h1:focus');
  await page.click('[data-dealer-tour] button[aria-label^="Enlarge"]');
  await page.waitForSelector('[data-dealer-tour] dialog[open]');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-dealer-tour] button[aria-label^="Enlarge"]:focus');
  await page.keyboard.press('PageUp');
  await page.waitForSelector('[data-home-step="dealer-shared-assets"] h1:focus');
  // Exercise all public journeys at desktop and phone canvas scales.
  for (const width of [1920, 430]) {
    if (width === 430) await page.emulateMediaFeatures([{name:'prefers-reduced-motion', value:'reduce'}]);
    await visit('/', width, width === 430 ? 760 : 1080);
    await checkHomeJourney(page, width);
  }
  console.log('PASS public owner journey, nine product previews and four package choices');
  console.log('PASS service provider selector, Accounting, Licensing, Finance and Insurance previews, and business package navigation');
  // The public API omits disabled offers. A direct link must select the available period.
  offers = {...homeOffers, plans: homeOffers.plans.filter(plan => plan.key !== 'business-standard-monthly')};
  await visit('/#dealer-paid');
  await page.waitForSelector('[data-business-signup]', {visible:true});
  assert.equal(await page.$eval('[data-business-signup]', link => link.getAttribute('href')),
    businessSignup('annual'));
  offers = homeOffers;
  console.log('PASS dealer journey, six previews, business signup offers and optional hosting');

  // The timed hero is still used by the gated previews. Exercise its shared
  // engine on a test-only route without granting access to either preview.
  await visit(storyRoute, 1920, 1080);
  await page.evaluate(() => document.querySelector('[data-story-pause-control][aria-pressed="true"]')?.click());
  const exploreViews = 'button[aria-label="Explore the views"]:enabled';
  await page.waitForSelector(exploreViews, { visible: true });
  await page.click(exploreViews);
  await page.waitForFunction(() => document.querySelector('[data-story-step]')?.dataset.storyStep === 'promise');
  const partnerViews = await page.$eval('ul[aria-label="Business partners"]', list => ({
    labels: [...list.children].map(item => item.querySelector('strong').textContent),
    details: [...list.children].map(item => item.querySelector('button').lastElementChild.textContent),
    controls: list.querySelectorAll('a,button,[tabindex]').length,
  }));
  assert.deepEqual(partnerViews.labels, ['Insurance', 'Finance', 'Business & Suppliers', 'Licence Renewal', 'Accounting']);
  assert.deepEqual(partnerViews.details, ['Sum insured', 'Outstanding balance', 'Parts and servicing', 'Expiry date', 'Book value']);
  assert.equal(partnerViews.controls, 5);
  for (const name of [...partnerViews.labels, 'Owner overview']) {
    await page.evaluate(label => {
      const button = [...document.querySelectorAll('[data-expanded="true"] button')]
        .find(node => node.querySelector('strong')?.textContent === label);
      button.click();
    }, name);
    await page.waitForFunction(label => document.querySelector('[data-expanded="true"] button[aria-pressed="true"] strong')?.textContent === label, {}, name);
  }
  await page.click('button[aria-label="Scroll down to explore atASSET"]');
  // Feature navigation is mounted only after the opening story reaches a card.
  await page.waitForSelector('#home-asset-question-worth', { visible: true });
  await page.evaluate(() => document.querySelector('#home-asset-question-worth').click());
  await page.waitForSelector('[data-feature-countdown]');
  // Avoid Puppeteer's implicit scroll: scrolling deliberately takes manual control of the story.
  await page.evaluate(() => document.querySelector('[data-feature-playback]').click());
  await page.waitForFunction(() => document.querySelector('[data-feature-playback]')?.getAttribute('aria-label') === 'Pause card animation');
  await page.waitForFunction(() => parseInt(document.querySelector('[data-feature-countdown] > span')?.textContent) < 10);
  const readSeconds = () => page.$eval('[data-feature-countdown] > span', el => parseInt(el.textContent));
  assert.ok(await readSeconds() < 10, 'Card countdown must decrease while playing');
  // Avoid Puppeteer's implicit scroll: scrolling deliberately takes manual control of the story.
  await page.evaluate(() => document.querySelector('[data-feature-playback]').click());
  await delay(150);
  const pausedSeconds = await readSeconds();
  await delay(1100);
  assert.equal(await readSeconds(), pausedSeconds, 'Pause must freeze the remaining time');
  // Avoid Puppeteer's implicit scroll: scrolling deliberately takes manual control of the story.
  await page.evaluate(() => document.querySelector('[data-feature-playback]').click());
  await page.waitForFunction(seconds => parseInt(document.querySelector('[data-feature-countdown] > span')?.textContent) < seconds, {}, pausedSeconds);
  assert.ok(await readSeconds() < pausedSeconds, 'Play must resume without resetting the countdown');
  console.log('PASS homepage logo start and card countdown pause/resume');

  // Exercise the real homepage cards as static previews. Capture
  // evidence before asserting so all five designs can be reviewed if one fails.
  const previewIssues = [];
  async function previewGeometry(hostSelector) {
    return page.$eval(hostSelector, host => {
      const bounds = host.getBoundingClientRect();
      const issues = [];
      const inside = (rect, parent) => rect.left >= parent.left - 2 && rect.top >= parent.top - 2 && rect.right <= parent.right + 2 && rect.bottom <= parent.bottom + 2;
      const elements = host.querySelectorAll('h2,h3,p,dt,dd,strong,small,img,[class*="miniFact"],[class*="manageTile"],[class*="reportRow"],[class*="issueCard"],[class*="serviceCard"]');
      for (const element of elements) {
        const rect = element.getBoundingClientRect();
        if (!rect.width || !rect.height || getComputedStyle(element).visibility === 'hidden') continue;
        const label = element.textContent.trim().slice(0, 70) || element.getAttribute('alt') || element.tagName;
        if (!inside(rect, bounds)) issues.push('Escapes card: ' + label);
        if (element.children.length === 0 && element.scrollWidth > element.clientWidth + 2) issues.push('Clipped text: ' + label);
        const paper = element.closest('[class*="worthReportPaper"]');
        if (paper && !inside(rect, paper.getBoundingClientRect())) issues.push('Escapes report: ' + label);
      }
      const sections = [...host.querySelectorAll('[class*="worthHeading"],[class*="worthValueBlock"],[class*="worthFacts"],[class*="worthBasis"]')];
      for (let index = 1; index < sections.length; index++) {
        if (sections[index - 1].getBoundingClientRect().bottom > sections[index].getBoundingClientRect().top + 1) issues.push('Valuation sections overlap');
      }
      return issues;
    });
  }
  for (const width of [1920, 430]) {
    await visit(storyRoute, width, width === 430 ? 760 : 1080);
    await page.evaluate(() => {
      const section = document.querySelector('section[data-story-step]');
      const sticky = section.querySelector('[class*="heroSticky"]');
      const scale = Number(document.querySelector('[data-website-canvas]').dataset.websiteScale);
      const start = section.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(sticky).top) * scale;
      const travel = Math.min(section.getBoundingClientRect().height - sticky.getBoundingClientRect().height, document.documentElement.scrollHeight - innerHeight - start);
      window.scrollTo({top: section.getBoundingClientRect().top + scrollY + travel * (3.5 / 8) - parseFloat(getComputedStyle(sticky).top) * scale, behavior: 'instant'});
    });
    await page.waitForFunction(() => document.querySelector('section[data-story-step]')?.dataset.storyStep === 'worth');
    // Check rendered visibility too: a changing data attribute can hide a blank viewport.
    const assertStoryPinned = async () => {
      // Scroll synchronization runs on requestAnimationFrame. Wait for its
      // observable result rather than assuming CI renders within 100 ms.
      await page.waitForFunction(() => {
        const stage = document.querySelector('[class*="heroSticky"]');
        const scale = Number(document.querySelector('[data-website-canvas]').dataset.websiteScale);
        return Math.abs(stage.getBoundingClientRect().top - parseFloat(getComputedStyle(stage).top) * scale) < 2;
      }, { timeout: 5000 });
      const geometry = await page.evaluate(() => {
        const stage = document.querySelector('[class*="heroSticky"]');
        const scale = Number(document.querySelector('[data-website-canvas]').dataset.websiteScale);
        return { top: stage.getBoundingClientRect().top, expected: parseFloat(getComputedStyle(stage).top) * scale };
      });
      assert.ok(Math.abs(geometry.top - geometry.expected) < 2, `story stage left viewport: ${JSON.stringify(geometry)}`);
    };
    await assertStoryPinned();
    // Simulate a browser losing sticky attachment inside the zoomed canvas.
    await page.evaluate(() => {
      document.querySelector('[class*="heroSticky"]').style.position = 'relative';
      window.dispatchEvent(new Event('scroll'));
    });
    await assertStoryPinned();
    await page.evaluate(() => {
      document.querySelector('[class*="heroSticky"]').style.position = '';
      window.dispatchEvent(new Event('scroll'));
    });
    await assertStoryPinned();

    for (const key of ['worth', 'have', 'manage', 'cost', 'attention']) {
      await page.click('#home-asset-question-' + key);
      await page.waitForFunction(key => document.querySelector('#home-asset-preview')?.dataset.activeQuestion === key, {}, key);
      await delay(1100);
      await page.screenshot({path:path.join(output, 'home-card-' + key + '-' + width + '.png')});
      const issues = await previewGeometry('#home-asset-preview');
      previewIssues.push(...issues.map(issue => width + '/' + key + ': ' + issue));
      const scene = await page.evaluate(() => {
        const card = document.querySelector('#home-asset-preview').getBoundingClientRect();
        const layer = document.querySelector('[class*="featureNarrativeLayer"][data-active="true"]');
        const blocks = [...layer.querySelectorAll('h2, [class*="featureNarrativeCopy"]')].map(el => el.getBoundingClientRect());
        const heading = layer.querySelector('h2');
        const range = document.createRange();
        range.selectNodeContents(heading);
        const lines = [...range.getClientRects()].filter(r => r.width > 0);
        const lineTops = new Set(lines.map(r => Math.round(r.top)));
        const right = document.querySelector('[data-card-side]')?.dataset.cardSide === 'right';
        return {
          fits: blocks.every(r => r.left >= -1 && r.right <= innerWidth + 1),
          separate: blocks.every(r => right ? r.right <= card.left + 1 : r.left >= card.right - 1),
          headingLines: lineTops.size,
        };
      });
      assert.ok(scene.fits, `${key}: narrative must fit the viewport`);
      assert.ok(scene.separate, `${key}: card and narrative must not overlap`);
      assert.ok(scene.headingLines <= 2, `${key}: heading should use at most two lines`);

      const narrativeFits = await page.$eval('[class*="featureNarrativeLayer"][data-active="true"]', element => {
        const rect = element.getBoundingClientRect();
        const stage = element.closest('[class*="storyHeroGrid"]').getBoundingClientRect();
        return rect.top >= stage.top - 2 && rect.bottom <= stage.bottom + 2;
      });
      if (!narrativeFits) previewIssues.push(width + '/' + key + ': Feature explanation escapes the stage');
      await page.click('#home-asset-preview');
      await page.keyboard.press('Enter');
      assert.equal(await page.$('[data-home-preview-dialog]'), null, 'Homepage cards must not open enlarged views');
      assert.equal(await page.$('#home-asset-preview [aria-haspopup="dialog"]'), null, 'Homepage cards must have no open control');
      if (key === 'manage') {
        const wrapped = await page.$$eval('#home-asset-preview [class*="manageTile"] strong, #home-asset-preview [class*="manageTile"] small', elements => elements.filter(element => {
          const range = document.createRange();
          range.selectNodeContents(element);
          const lines = [...range.getClientRects()].filter(rect => rect.width > 0);
          const tile = element.closest('[class*="manageTile"]').getBoundingClientRect();
          return lines.length !== 1 || lines.some(rect => rect.left < tile.left || rect.right > tile.right);
        }).map(element => element.textContent));
        assert.deepEqual(wrapped, [], 'Manage action titles and descriptions must remain complete on one line');
      }
      if (key === 'attention') {
        const heading = await page.$eval('[class*="featureNarrativeLayer"][data-active="true"] h2', element => {
          const textNodes = [...element.childNodes].filter(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
          const lines = textNodes.flatMap(node => {
            const range = document.createRange();
            range.selectNodeContents(node);
            return [...range.getClientRects()].filter(rect => rect.width > 0);
          });
          return { text: textNodes.map(node => node.textContent.trim()), count: lines.length,
            fits: lines.every(rect => rect.left >= 0 && rect.right <= document.documentElement.clientWidth + 1) };
        });
        assert.deepEqual(heading.text, ['Keep maintenance', 'on track.']);
        assert.equal(heading.count, 2, 'Maintenance heading must occupy exactly two lines');
        assert.ok(heading.fits, 'Maintenance heading must fit the visible canvas');
      }
    }
    await fs.writeFile(path.join(output, 'home-card-layout-results.json'), JSON.stringify(previewIssues, null, 2));
  }
  assert.deepEqual(previewIssues, [], 'Homepage cards must fit without clipped text or overlapping valuation sections');
  console.log('PASS five static homepage cards and two-line maintenance heading: desktop and narrow viewport');
  for(const [name,route,auth] of (process.env.CANVAS_INTERACTIONS_ONLY?[]:[['home','/',false],['story',storyRoute,false],['estimate','/valuation',false],['register','/canvas-validation?page=register',true],['marketplace','/canvas-validation?page=marketplace',true],['fuel','/canvas-validation?page=fuel',true],['account','/canvas-validation?page=account',true]])) {
    signedIn=auth;
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await page.evaluate(()=>sessionStorage.clear());
    let reference;
    for(const width of widths) {
      await visit(route,width);
      const actual=await geometry();
      if (name === 'story') await assertHeroFitsViewport();
      if (name === 'marketplace') {
        const left = await page.$eval('aside[aria-label="Marketplace filters"]', sidebar => sidebar.getBoundingClientRect().left);
        assert.ok(Math.abs(left) < 1, `Marketplace sidebar starts at ${left}px on a ${width}px screen`);
      }
      assert.ok(Math.abs(actual.scale-Math.min(1.2,width/1440))<.012,`${name}/${width}: automatic scale`);
      assert.ok(Math.abs(actual.width-1440)<.1,`${name}/${width}: logical canvas width`);
      assert.ok(actual.headerFits,`${name}/${width}: header controls overlap or escape the canvas`);
      assert.ok(actual.scroll<=width+1,`${name}/${width}: unexpected horizontal overflow ${actual.scroll}`);
      if(!reference) reference=actual.items;
      assert.equal(actual.items.length,reference.length,`${name}/${width}: composition changed`);
      actual.items.forEach((item,i)=>{
        assert.equal(item.display,reference[i].display,`${name}/${width}: display changed`);
        assert.ok(Math.abs(item.width-reference[i].width)<Math.max(item.rounding/actual.scale,reference[i].width*.015),`${name}/${width}: ${item.selector} width ${item.width} vs ${reference[i].width}`);
        // The story hero deliberately fits the visible viewport so its scroll prompt stays visible.
        // Its exact height is checked separately; all other canvas geometry stays fixed.
        if (item.selector !== '[class*="storyHeroGrid"]') assert.ok(Math.abs(item.height-reference[i].height)<2/actual.scale,`${name}/${width}: ${item.selector} height ${item.height} vs ${reference[i].height}`);
        assert.ok(Math.abs(item.font-reference[i].font)<.02,`${name}/${width}: typography changed`);
      });
      await page.screenshot({path:path.join(output,`${name}-${width}.png`)});
      reports.push({name,width,scale:actual.scale,elements:actual.items.length});
    }
    console.log(`PASS ${name}: ${widths.length} widths`);
  }
  // Height controls the visible story hero, without changing other composition.
  await visit(storyRoute,1366,768);const tall=await geometry();await page.setViewport({width:1366,height:600});
  // Wait for the visual viewport resize event and React layout effect to settle.
  // A fixed 150ms delay intermittently measured the previous viewport height.
  await page.waitForFunction(() => {
    const canvas = document.querySelector('[data-website-canvas]');
    const hero = canvas?.querySelector('[class*="storyHeroGrid"]');
    if (!hero) return false;
    const scale = Number(canvas.dataset.websiteScale);
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    return Math.abs(hero.getBoundingClientRect().height / scale - (Math.min(900, innerHeight / scale) - 5.75 * rem)) < 2;
  }, { timeout: 5000 });
  const short=await geometry();
  await assertHeroFitsViewport();
  assert.equal(tall.scale,short.scale);
  const withoutHeroHeight = items => items.map(item => item.selector === '[class*="storyHeroGrid"]' ? {...item, height: 0} : item);
  assert.deepEqual(withoutHeroHeight(tall.items),withoutHeroHeight(short.items));
  // Autoplay may have advanced before visit() pauses it. Scrolling is absolute:
  // 68.75% of the eight-stage track selects Manage (index 5); the top selects Brand.
  // Do not use the incidental paused autoplay frame as the return-to-top target.
  await page.evaluate(()=>{const section=document.querySelector('section[data-story-step]'),sticky=section.querySelector('[class*="heroSticky"]'),scale=Number(document.querySelector('[data-website-canvas]').dataset.websiteScale);window.scrollTo({top:section.getBoundingClientRect().top+scrollY+Math.min(section.getBoundingClientRect().height-sticky.getBoundingClientRect().height,document.documentElement.scrollHeight-innerHeight-(section.getBoundingClientRect().top+scrollY-parseFloat(getComputedStyle(sticky).top)*scale))*(5.5/8)-parseFloat(getComputedStyle(sticky).top)*scale,behavior:'instant'})});
  await page.waitForFunction(()=>document.querySelector('section[data-story-step]')?.dataset.storyStep==='manage',{timeout:10000});
  await page.evaluate(()=>window.scrollTo({top:0,left:0,behavior:'instant'}));
  await page.waitForFunction(()=>document.querySelector('section[data-story-step]')?.dataset.storyStep==='brand',{timeout:10000});
  console.log('PASS story scroll: Manage at 68.75%, Brand at the top');
  // Header actions, notifications, Manage and the footer use real components.
  signedIn=true;await page.evaluate(()=>sessionStorage.clear());
  await visit('/', 1366, 768);
  assert.ok((await geometry()).headerFits, 'Owner controls fit the homepage header');
  await compareSubscriptionHeader();
  assert.deepEqual(await page.$$eval('[data-header-nav-viewport] a', links => links.map(link => link.pathname)),
    ['/', '/asset-register', '/workspace', '/valuation']);
  await page.click('[aria-label="Open manage menu"]');
  await page.waitForSelector('#header-account-menu', {visible:true});
  assert.ok(await page.$eval('#header-account-menu', menu =>
    menu.getBoundingClientRect().right <= document.documentElement.clientWidth + 1), 'Manage stays inside the screen');
  await page.keyboard.press('Escape');
  // Compare visible panel borders, including the nested white valuation and chooser cards.
  for (const viewport of [1440, 1920, 768]) {
    let reference;
    const panels = [
      ['shared-assets', '[class*="titlePanel"] > div'],
      ['workspace', '[data-workspace-page] > div'],
      ['value-asset', '#valuation-wizard-card'],
      ['cost-choices', '[class*="entryCard"]'],
      ['advert-studio', '[class*="entryCard"]'],
    ];
    for (const [view, selector] of panels) {
      await visit('/canvas-validation?page=' + view, viewport);
      await page.waitForSelector(selector, {visible:true});
      const edges = await page.$eval(selector, panel => {
        const canvas = panel.closest('[data-website-canvas]');
        const scale = Number(canvas.dataset.websiteScale);
        const rect = panel.getBoundingClientRect();
        const origin = canvas.getBoundingClientRect().left;
        return [(rect.left - origin) / scale, (rect.right - origin) / scale];
      });
      if (!reference) reference = edges;
      assert.ok(edges.every((edge, i) => Math.abs(edge - reference[i]) <= 1),
        `${view} panel at ${viewport}px: ${edges} vs Shared Assets ${reference}`);
    }
  }
  await visit('/canvas-validation?page=cost-ledger',1920,870);
  await page.click('button[data-tooltip="Download your cost records."]');
  const costPicker = '[role="dialog"]:has([data-category="repair"])';
  async function ledgerStep(step, choice) {
    await page.waitForFunction(n => document.querySelector('[role="dialog"] header small')?.textContent.trim() === 'Step ' + n + ' of 6', {}, step);
    const selector = '[role="dialog"] ' + choice;
    await page.waitForSelector(selector, { visible: true });
    await page.click(selector);
  }
  await page.waitForSelector('[data-asset-choice-toolbar] input[aria-label="Search saved assets"]', {visible:true});
  await ledgerStep(1, '[data-asset-choice-row]:first-child');
  await ledgerStep(2, '[aria-label="Which costs?"] button:nth-child(2)');
  await page.waitForSelector(costPicker);
  for (const width of [1920, 430]) {
    await page.setViewport({width, height:870});
    await page.waitForFunction(selector => {
      const dialog = document.querySelector(selector);
      const bounds = dialog.getBoundingClientRect();
      const scale = Number(dialog.closest('[data-website-canvas]').dataset.websiteScale);
      const grid = dialog.querySelector('[data-category]').parentElement;
      return bounds.width / scale > 1000 && bounds.left >= -1 && bounds.right <= innerWidth + 1
        && dialog.scrollWidth <= dialog.clientWidth + 1 && getComputedStyle(grid).gridTemplateColumns.split(' ').length === 4;
    }, {timeout:5000}, costPicker);
  }
  await ledgerStep(2, '[data-category="repair"]');
  await ledgerStep(3, '[aria-label="Which suppliers?"] button:first-child');
  await ledgerStep(4, '[data-choice="all"]');
  await ledgerStep(5, '[data-choice="all"]');
  await ledgerStep(6, 'footer button:last-child');
  await page.waitForSelector('[aria-label="Report format"]');
  const formats = await page.$eval('[aria-label="Report format"]', el => el.textContent);
  assert.match(formats, /PDF report/);
  assert.match(formats, /Excel workbook/);
  await page.click('[data-export-back]');
  await page.waitForSelector('[data-months="true"]', {visible:true});
  console.log('PASS Cost Ledger download uses the full category grid, six filters and PDF or Excel');
  await visit('/canvas-validation?page=account',768);
  await page.click('[aria-label="Open manage menu"]');await page.waitForSelector('[class*="accountPopover"]');
  assert.ok(await page.$('[data-header-nav-viewport] a[href="/asset-register"]'));
  assert.equal(await page.$eval('#header-account-menu a[href="/asset-registers"]', link => link.textContent), 'Manage Asset Registers');
  assert.deepEqual(await page.$eval('#header-account-menu [role="menuitem"]', link => [link.getAttribute('href'), link.textContent]), ['/account', 'Account']);
  assert.equal(await page.$$eval('#header-account-menu a[href="/account"]', links => links.length), 1);
  assert.equal(await page.$$eval('#header-account-menu a', links => links.length), 12);
  assert.equal(await page.$('#header-account-menu a[href="/shared-enquiries"]'), null);
  await page.screenshot({path:path.join(output,'manage-768.png')});await page.click('[aria-label="Open manage menu"]');
  await page.click('[aria-label^="Notifications"]');await page.waitForSelector('[aria-label="Close notifications"]');
  assert.equal(await page.$eval('[aria-label="Close notifications"]',e=>Boolean(e.closest('#aim4price-website-overlays'))),true);
  await page.screenshot({path:path.join(output,'notifications-768.png')});await page.click('[aria-label="Close notifications"]');
  await page.$eval('[aria-label="Open footer"]',e=>e.click());await delay(500);await page.$eval('footer',e=>e.scrollIntoView({block:'end',behavior:'instant'}));await page.screenshot({path:path.join(output,'footer-open-768.png')});const footerOpen=await page.$eval('footer',e=>e.getBoundingClientRect().height);
  await page.$eval('[aria-label="Collapse footer"]',e=>e.click());await delay(500);assert.ok(footerOpen>await page.$eval('footer',e=>e.getBoundingClientRect().height));
  // Initially open portal, anchor geometry, custom account select, manual sizing.
  await visit('/canvas-validation',768);
  await page.waitForSelector('#canvas-test-dropdown');
  async function dropdownGeometry() {
    await page.waitForFunction(()=>document.querySelector('#canvas-test-dropdown')?.style.visibility==='visible');
    return page.evaluate(()=>{
      const anchor=document.querySelector('[aria-controls="canvas-test-dropdown"]').getBoundingClientRect(),menu=document.querySelector('#canvas-test-dropdown'),rect=menu.getBoundingClientRect();
      return {gap:rect.top-anchor.bottom,left:rect.left-anchor.left,width:rect.width-anchor.width,scale:Number(document.querySelector('[data-website-canvas]').dataset.websiteScale),scrollX:window.scrollX,bodyScrollLeft:document.body.scrollLeft,inRoot:!!menu.closest('#aim4price-website-overlays')};
    });
  }
  for(let i=0;i<3;i++) {const g=await dropdownGeometry();assert.ok(g.inRoot);assert.ok(Math.abs(g.left)<1);assert.ok(Math.abs(g.width)<1);assert.ok(Math.abs(g.gap-8*g.scale)<1);await page.click('[aria-label="Zoom in"]');await page.click('[aria-label="Close page size"]');await page.evaluate(()=>window.scrollTo({left:0,top:0,behavior:'instant'}));await delay(150);}
  await page.reload({waitUntil:'networkidle2'});
  // A fresh visit drops the manual override and fits the current screen.
  // The reserved scrollbar gutter reduces the usable canvas width below outerWidth.
  // Check Auto against the actual page box, rather than assuming all 768 pixels are available.
  await page.waitForFunction(()=>document.querySelector('[data-site-workspace-zoom-controls]')?.getAttribute('data-zoom-preference')==='auto' && Number(document.querySelector('[data-website-canvas]')?.dataset.websiteScale)===document.documentElement.getBoundingClientRect().width/1440,{timeout:15000});
  const resetGeometry=await page.evaluate(()=>({scale:Number(document.querySelector('[data-website-canvas]').dataset.websiteScale),width:document.documentElement.getBoundingClientRect().width}));
  assert.equal(resetGeometry.scale,resetGeometry.width/1440);
  await page.click('[aria-controls="canvas-test-dropdown"]');
  await page.click('[aria-haspopup="listbox"]:not([aria-controls="canvas-test-dropdown"])');
  await page.waitForSelector('[role="option"]');await page.$$eval('[role="option"]',els=>els.find(e=>e.textContent.includes('Second option')).click());
  assert.ok(await page.$eval('[aria-haspopup="listbox"]:not([aria-controls="canvas-test-dropdown"])',e=>e.textContent.includes('Second option')));
  await page.click('[data-site-workspace-zoom-controls] button:nth-child(2)');
  assert.equal(await page.$eval('[data-site-workspace-zoom-controls]',e=>e.dataset.zoomPreference),'auto');
  // A real Asset Register dialog stays scaled and reachable at both extremes.
  await visit('/canvas-validation?page=register',430,600);
  const firstChoice = 'button[data-entry="one"]';
  async function openAssetChoice(entry) {
    if (entry) {
      await page.click('button[data-entry="' + entry + '"]');
    } else {
      await page.$eval('button[data-tooltip="Add assets to your register."]', button => button.click());
    }
    const destination = '[role="dialog"]';
    await page.waitForFunction(()=>Array.from(document.querySelectorAll('[role="dialog"]')).some(dialog=>dialog.textContent.includes('Choose asset register')));
    const registers = `${destination} [aria-label="Available asset registers"]`;
    await page.waitForSelector(registers);
    assert.ok(await page.$(`${destination} input[aria-label="Search asset registers"]`));
    assert.ok(await page.$$eval(`${destination} button`, elements=>elements.some(element=>element.textContent.includes('Add Register'))));
    assert.equal(await page.$$eval(`${destination} button`, elements=>elements.some(element=>element.textContent.trim()==='Continue')),false,'A register card advances directly');
    await page.$$eval(`${registers} button`, elements=>{
      const register=elements.find(element=>element.textContent.includes('Test farm'));
      if(!register) throw new Error('Fixture Asset Register is missing from destination cards');
      register.click();
    });
    await page.waitForSelector('[aria-labelledby="add-asset-choice-title"]');
    assert.equal(await page.$(registers),null,'Continuing with the selected register closes the picker and opens Add Asset options');
  }
  await page.waitForSelector(firstChoice, {visible:true});
  assert.equal(await page.$eval(firstChoice, button => button.closest('section')?.querySelector('h2')?.textContent), 'Start here');
  await page.focus(firstChoice);
  await page.keyboard.press('Enter');
  const registerSearch = '[role="dialog"] input[aria-label="Search asset registers"]';
  await page.waitForFunction(selector => document.activeElement?.matches(selector), {}, registerSearch);
  await page.keyboard.press('Escape');
  await page.waitForSelector(registerSearch, {hidden:true});
  assert.ok(await page.$eval(firstChoice, button => document.activeElement === button), 'Closing the picker returns focus to the onboarding choice');
  for (const [entry, title] of [['one','Add 1 asset'], ['edit','Add in a sheet'], ['file','Import assets']]) {
    await openAssetChoice(entry);
    assert.equal(await page.$eval('#add-asset-choice-title', el => el.textContent), title);
    await page.click('[aria-label="Close add asset options"]');
  }
  await openAssetChoice();
  assert.equal(await page.$eval('#add-asset-choice-title', el => el.textContent), 'Add assets');
  assert.equal(await page.$eval('[aria-labelledby="add-asset-choice-title"]',e=>Boolean(e.closest('[data-website-canvas]'))),true);
  const autoModalWidth=await page.$eval('[aria-labelledby="add-asset-choice-title"]',e=>parseFloat(getComputedStyle(e).width));
  await page.screenshot({path:path.join(output,'register-modal-auto-430.png')});
  // Long import mappings must scroll independently of their footer.
  await page.setViewport({width:1745,height:776});
  await checkAssetImportLayout(page);
  await page.click('[aria-label="Close add asset options"]');
  // A forty-row sheet adds pagination at the short desktop height where it used to overlap Back.
  await openAssetChoice();
  const assetDialog = '[aria-labelledby="add-asset-choice-title"]';
  await page.click(assetDialog + ' [data-tone="green"]');
  await page.waitForFunction(() => document.querySelector('#add-asset-choice-title')?.textContent === 'Add multiple assets');
  await page.click(assetDialog + ' [data-tone="green"]');
  await page.waitForSelector('input[aria-label="Asset name row 1"]');
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Asset name row 1');
  assert.ok(await page.$eval(assetDialog + ' footer button[class*="primary"]', b => b.disabled));
  assert.match(await page.$eval(assetDialog + ' [role="status"]', node => node.textContent), /paste rows from Excel/);
  assert.ok(await page.$eval(assetDialog + ' [data-sheet-scroll]', grid => {
    const name = grid.querySelector('thead [data-name-column]');
    const left = name.getBoundingClientRect().left;
    grid.scrollLeft = 450;
    const pinned = grid.scrollLeft > 300 && Math.abs(name.getBoundingClientRect().left - left) < 2;
    grid.scrollLeft = 0;
    return pinned;
  }), 'Asset name stays visible while scrolling across the default sheet');
  await page.$eval('input[aria-label="Asset name row 1"]', input => {
    const data = new DataTransfer();
    data.setData('text/plain', Array.from({length:40}, (_, i) => 'Pump ' + (i + 1)).join('\n'));
    input.dispatchEvent(new ClipboardEvent('paste', {clipboardData:data, bubbles:true, cancelable:true}));
  });
  const defaults = await page.$$eval(assetDialog + ' tr[data-row="0"] input[data-field]', cells => cells.map(c => c.dataset.field));
  assert.deepEqual(defaults, ['title','category','make','model','year','serial','condition','usage','unit','value','replacement']);
  const pager = assetDialog + ' footer nav[aria-label="Sheet pages"]';
  await page.waitForSelector(pager);
  const selectAllRows = assetDialog + ' input[aria-label="Select all rows"]';
  const editRow = assetDialog + ' button[aria-label="Edit row 1"]';
  await page.click(assetDialog + ' label:has(input[aria-label="Select row 1"])');
  assert.ok(await page.$eval(selectAllRows, input => input.indeterminate));
  await page.click(editRow);
  await page.waitForSelector('dialog[open] #asset-sheet-tool-title');
  assert.equal(await page.$eval('#asset-sheet-tool-title', el => el.textContent), 'Edit row 1');
  await page.keyboard.press('Escape');
  await page.waitForSelector('dialog[open] #asset-sheet-tool-title', {hidden: true});
  assert.ok(await page.$eval(editRow, button => document.activeElement === button));
  assert.equal(await page.$eval(assetDialog + ' [role="status"]', el => el.textContent), '1 selected');
  await page.focus(selectAllRows);
  await page.keyboard.press('Space');
  assert.equal(await page.$eval(assetDialog + ' [role="status"]', el => el.textContent), '40 selected');
  await page.keyboard.press('Space');
  assert.ok(await page.$eval(selectAllRows, input => !input.checked && !input.indeterminate));
  for (const [button, firstRow] of [['Next', 21], ['Previous', 1]]) {
    const footer = await page.$eval(assetDialog + ' footer', element => {
      const buttons = Array.from(element.querySelectorAll('button'));
      const overlap = buttons.some((a, i) => buttons.slice(i + 1).some(b => {
        const x = a.getBoundingClientRect(), y = b.getBoundingClientRect();
        return Math.min(x.right, y.right) > Math.max(x.left, y.left) && Math.min(x.bottom, y.bottom) > Math.max(x.top, y.top);
      }));
      return {overlap, reachable: buttons.filter(b => !b.disabled).every(b => {
        const r = b.getBoundingClientRect();
        return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('button') === b;
      }), labels: buttons.map(b => b.textContent.trim())};
    });
    assert.deepEqual(footer.labels, [firstRow === 21 ? '1–20 of 40 rows' : '21–40 of 40 rows', '', '', 'Review 40 assets']);
    assert.ok(footer.reachable && !footer.overlap, 'Every sheet footer action has its own hit target');
    await page.click(pager + ` button[aria-label="${button} page"]`);
    await page.waitForSelector(`input[aria-label="Asset name row ${firstRow}"]`);
  }
  // The widest name and the invalid year are outside the first page of this sheet.
  const nameGrip = assetDialog + ' [aria-label="Resize Asset name column"]';
  await page.click(pager + ' button[aria-label="Next page"]');
  await page.waitForSelector('input[aria-label="Asset name row 40"]');
  await page.type('input[aria-label="Asset name row 40"]', ' with high-pressure irrigation pump and control panel'.repeat(3));
  await page.type('input[aria-label="Year row 39"]', 'bad');
  await page.click(pager + ' button[aria-label="Previous page"]');
  await page.waitForSelector('input[aria-label="Asset name row 1"]');
  await page.click(nameGrip, {clickCount: 2});
  const fittedWidth = await page.$eval(nameGrip, e => Number(e.getAttribute('aria-valuenow')));
  assert.ok(fittedWidth > 640, 'Fit includes the long name on the second page');
  await page.focus(nameGrip);
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.$eval(nameGrip, e => Number(e.getAttribute('aria-valuenow'))), fittedWidth + 12);
  await page.click(assetDialog + ' footer button[class*="primary"]');
  await page.waitForFunction(() => {
    const input = document.querySelector('input[aria-label="Year row 39"]');
    if (!input || document.activeElement !== input) return false;
    const r = input.getBoundingClientRect();
    return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === input;
  });
  await page.setViewport({width:430,height:600});
  async function openSheetTool(label) {
    await page.$$eval(assetDialog + ' [aria-label="Sheet tools"] button', (buttons, name) =>
      buttons.find(b => b.textContent.trim() === name).click(), label);
    await page.waitForSelector('dialog[open]');
  }
  async function openColumnAction(label) {
    await openSheetTool('Columns');
    await page.$$eval('dialog[open] button', (buttons, name) =>
      buttons.find(b => b.textContent.trim() === name).click(), label);
  }
  await openColumnAction('Reorder columns');
  assert.equal(await page.$$eval('dialog[open] [aria-label="Move Brand left"]', buttons => buttons.length), 1);
  await page.click('button[aria-label="Move Brand left"]');
  await page.click('dialog[open] footer button:last-child');
  assert.deepEqual(await page.$$eval('tr[data-row="38"] input[data-field]', cells => cells.slice(0,3).map(c => c.dataset.field)), ['title','make','category']);
  await openColumnAction('Add column');
  await page.waitForSelector('dialog[open] [data-detail="note"]');
  await page.click('dialog[open] [data-detail="note"]');
  await page.click('dialog[open] footer button:last-child');
  await page.type('input[aria-label="Replacement price row 39"]', '115000');
  const vat = assetDialog + ' [aria-label="VAT on sheet values"]';
  assert.equal(await page.$(vat + ' button[role="switch"]'), null);
  await page.select(vat + ' [data-vat-field="all"] select','Including VAT');
  await page.type('input[aria-label="Current value row 39"]', '50000');
  await page.click(vat + ' button[class*="vatMode"]');
  await page.click(vat + ' [data-vat-field="value"] button[role=switch]');
  await openColumnAction('Add column');
  await page.click('dialog[open] [data-detail="custom"]');
  await page.type('dialog[open] [aria-label="Custom field name"]', 'Insurance reference');
  await page.click('dialog[open] footer button:last-child');
  const customCell = 'input[aria-label="Insurance reference row 39"]';
  await page.waitForSelector(customCell);
  await page.type(customCell, '000129');
  async function toggleReference() {
    await openSheetTool('Columns');
    const field = 'dialog[open] input[aria-label="Insurance reference"]';
    const next = 'dialog[open] [aria-label="Column pages"] button:last-child';
    while (!await page.$(field)) {
      assert.ok(await page.$eval(next, button => !button.disabled), 'Custom column is available in Manage columns');
      await page.click(next);
    }
    await page.click(field);
  }
  await toggleReference();
  await page.click('dialog[open] footer button:last-child');
  assert.equal(await page.$(customCell), null);
  await toggleReference();
  await page.click('dialog[open] footer button:last-child');
  assert.equal(await page.$eval(customCell, cell => cell.value), '000129');
  const badYear = 'input[aria-label="Year row 39"]';
  await page.focus(badYear);
  await page.keyboard.down('Control');
  await page.keyboard.press('a');
  await page.keyboard.up('Control');
  await page.keyboard.press('Backspace');
  await page.click(assetDialog + ' footer button[class*="primary"]');
  await page.waitForSelector('[aria-label="Assets to add"]');
  await page.click('[aria-label="Review pages"] button[aria-label="Next page"]');
  const reviewed = await page.$eval('[aria-label="Assets to add"] tbody tr:nth-child(19)', tr => tr.textContent.replace(/[^a-zA-Z0-9]/g,''));
  assert.match(reviewed, /50000excludingVAT/);
  assert.match(reviewed, /115000includingVATR100000excludingVATtosave/);
  await page.click('[aria-label="Close add asset options"]');
  // Set the intended 150% scenario directly; repeated steps depend on the
  // current automatic scale and no longer stop at the former 150% maximum.
  await page.$eval('[aria-label="Zoom in"]',e=>e.click());
  await page.waitForSelector('#website-zoom-slider', {visible:true});
  await page.$eval('#website-zoom-slider',e=>{
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'150');
    e.dispatchEvent(new Event('input',{bubbles:true}));
    e.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await page.waitForFunction(()=>Number(document.querySelector('[data-website-canvas]').dataset.websiteScale)===1.5);
  await page.$eval('[aria-label="Close page size"]',e=>e.click());
  await openAssetChoice();
  const safety=await page.$eval('[aria-labelledby="add-asset-choice-title"]',dialog=>{
    const overlay=dialog.closest('[data-website-overlay]'),r=dialog.getBoundingClientRect();
    overlay.scrollTo({left:overlay.scrollWidth,top:overlay.scrollHeight,behavior:'instant'});
    const backdrop=overlay.querySelector(':scope > [data-website-overlay]:empty').getBoundingClientRect();
    return {backdropLeft:backdrop.left,backdropRight:backdrop.right,viewportWidth:document.documentElement.getBoundingClientRect().width,logicalWidth:parseFloat(getComputedStyle(dialog).width),top:r.top,left:r.left,scrollable:overlay.scrollWidth>=overlay.clientWidth,bodyOwnsScroll:document.body.scrollLeft>0};
  });
  assert.ok(safety.top>=-1 && safety.left>=-1,'enlarged dialog starts in reachable scroll space');
  assert.ok(Math.abs(safety.logicalWidth-autoModalWidth)<.1,'manual sizing preserves the canonical modal width');
  assert.ok(Math.abs(safety.backdropLeft)<1 && safety.backdropRight>=safety.viewportWidth-1,'backdrop covers the viewport while the modal scrolls');
  assert.ok(safety.scrollable);assert.equal(safety.bodyOwnsScroll,false);
  await page.screenshot({path:path.join(output,'register-modal-manual-430.png')});
  await page.$eval('[aria-label="Close add asset options"]',e=>e.click());
  await page.$eval('[data-site-workspace-zoom-controls] button:nth-child(2)',e=>e.click());
  await visit('/canvas-validation',768);
  // Browser zoom changes CSS viewport width while unzoomed outerWidth is stable.
  const before=await page.$eval('[data-website-canvas]',e=>Number(e.dataset.websiteScale));
  await page.evaluate(()=>sessionStorage.setItem('canvas-test-unzoomed-width',String(innerWidth)));
  await page.setViewport({width:512,height:600,deviceScaleFactor:1.5});await delay(150);
  assert.equal(await page.$eval('[data-website-canvas]',e=>Number(e.dataset.websiteScale)),before);
  console.log('PASS height, portals, anchored menus, manual sizing/fresh-visit Auto, footer, Manage, notifications, browser-zoom geometry');
  // Website surfaces must reach the screen edges without widening their content.
  for (const requestedScale of [.91, .5]) {
    await page.setViewport({width:1920,height:1080,deviceScaleFactor:1});
    await page.goto(url+'/valuation',{waitUntil:'networkidle2',timeout:120000});
    // Network idle can precede hydration of the page-size controls.
    await page.waitForSelector('[aria-label="Zoom in"]', {visible:true});
    await page.click('[aria-label="Zoom in"]');
    await page.waitForSelector('#website-zoom-slider', {visible:true});
    await page.$eval('#website-zoom-slider',(e,scale)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,String(scale*100));e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));},requestedScale);
    await page.click('[aria-label="Close page size"]');
    await page.waitForFunction(scale=>Number(document.querySelector('[data-website-canvas]')?.dataset.websiteScale)===scale,{},requestedScale);
    const surfaces=await page.evaluate(()=>{
      const header=document.querySelector('header:has(a[aria-label="Go to atASSET home"])');
      const rect=header.getBoundingClientRect(),style=getComputedStyle(header.closest('main'));
      return {left:rect.left,right:rect.right,viewport:document.documentElement.getBoundingClientRect().width,image:style.backgroundImage,color:style.backgroundColor};
    });
    assert.ok(Math.abs(surfaces.left)<2&&Math.abs(surfaces.right-surfaces.viewport)<2,`header reaches both viewport edges: ${JSON.stringify(surfaces)}`);
    assert.equal(surfaces.image,'none','Estimate uses shared pattern');
    assert.equal(surfaces.color,'rgba(0, 0, 0, 0)');
    await page.$eval('[aria-label="Open footer"]',e=>e.click());await delay(850);
    const footerSurfaces=await page.$$eval('footer [class*="footerPanel"],footer [class*="footerDock"]',elements=>elements.map(e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,viewport:document.documentElement.getBoundingClientRect().width}}));
    assert.equal(footerSurfaces.length,2);
    for(const surface of footerSurfaces)assert.ok(Math.abs(surface.left)<2&&Math.abs(surface.right-surface.viewport)<2,`footer panel and dock reach both viewport edges: ${JSON.stringify(surface)}`);
    await page.$eval('footer',e=>e.scrollIntoView({block:'end',behavior:'instant'}));
    await page.screenshot({path:path.join(output,`footer-full-width-${requestedScale}.png`)});
  }
  console.log('PASS Estimate shared background and full-width header/footer at 91% and 50%');
  for (const role of ['owner-app', 'dealer', 'middleman', 'field-manager']) {
    await page.setViewport({width:430,height:900,isMobile:true,hasTouch:true,deviceScaleFactor:1});
    await page.goto(url + '/' + role + '/login', {waitUntil:'domcontentloaded',timeout:120000});
    assert.equal(new URL(page.url()).pathname, '/auth');
    assert.equal(new URL(page.url()).searchParams.get('returnTo'), '/workspace');
    await page.waitForSelector('[data-website-canvas]');
    assert.equal(await page.$eval('link[rel="manifest"]', link => new URL(link.href).pathname), '/manifest.webmanifest');
  }
  assert.deepEqual(errors,[],'browser runtime errors');
  if(reports.length) await fs.writeFile(path.join(output,'results.json'),JSON.stringify(reports,null,2));
  await page.close();
}
async function main() {
  await fs.mkdir(output,{recursive:true});
  const external=process.env.CANVAS_TEST_URL;let server,browser;const fixture=path.join(root,'app/canvas-validation');
  try {
    if(!external) {
      await fs.mkdir(fixture);await fs.copyFile(path.join(root,'tests/fixtures/website-canvas-page.tsx'),path.join(fixture,'page.tsx'));
      server=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','-p','3030'],{cwd:root,env:{...process.env,PGHOST:'127.0.0.1',PGPORT:'5432',PGUSER:'canvas_validation',PGPASSWORD:'local-validation-only',PGDATABASE:'canvas_validation',BETTER_AUTH_SECRET:'canvas-local-validation-secret-not-for-production'},stdio:['ignore','pipe','pipe']});
      await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Next startup timed out')),90000);server.stdout.on('data',data=>{if(data.toString().includes('Ready')){clearTimeout(timer);resolve()}});server.stderr.on('data',data=>process.stderr.write(data));server.once('exit',code=>{clearTimeout(timer);reject(Error(`Next exited ${code}`))})});
    }
    await fs.mkdir(output,{recursive:true});
    browser=await puppeteer.launch({executablePath:process.env.CANVAS_BROWSER_PATH||await chromium.executablePath(),args:process.env.CANVAS_BROWSER_PATH?['--no-sandbox','--disable-dev-shm-usage']:chromium.args,headless:true,pipe:!process.env.CANVAS_BROWSER_PATH});
    await check(browser,external||'http://127.0.0.1:3030');
  } finally {
    if(browser) await browser.close();
    if(server) {
      // Remove only the files this runner owns, before stopping Next's worker.
      for(const file of [path.join(fixture,'page.tsx'),path.join(root,'.next/types/app/canvas-validation/page.ts')]) {
        await fs.unlink(file).catch(error=>{if(error.code!=='ENOENT')throw error});
      }
      await fs.rmdir(fixture).catch(error=>{if(error.code!=='ENOENT')throw error});
      server.kill();
    }
  }
}
main().catch(error=>{console.error(error);process.exitCode=1});
