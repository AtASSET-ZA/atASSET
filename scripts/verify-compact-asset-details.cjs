const setVat = require('../tests/helpers/vat-switch.cjs');
/* Exercise the real register dialogs, including tracking at the user’s 106% page size. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const puppeteer = require('puppeteer-core');
const chromium = require('@sparticuz/chromium');
const {siteContext} = require('../tests/helpers/load-ts.cjs')('lib/asset-site.ts');
const root = path.resolve(__dirname, '..');
const fixture = path.join(root, 'app/compact-details-validation');
const output = process.env.REPORT_OUTPUT_DIR || path.join(root, '.next/compact-details-validation');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const assets = Array.from({ length: 25 }, (_, i) => ({
  id: String(i + 1), userId: 'test', registerId: null, title: `Vehicle ${String(i + 1).padStart(2, '0')}`,
  meta: 'Year Model: 2023 · Usage: 115 739 km · Condition: Good',
  serialNumber: `SKB ${i + 1}`, categoryLabel: 'Bakkies / LDVs',
  selectedMethod: 'basic', yearModel: 2023, usage: 115739, hours: 115739,
  usageMetric: 'km', usageReading: 115739, condition: 'Good', value: 300000,
  selectedValueExVat: 300000, replacementPriceExVat: 500000,
  kind: 'vehicle', specsJson: {}, brandName: 'Toyota', modelName: 'Hilux',
  assetTypeLabel: 'Bakkies / LDVs', equipmentFamilyKey: '', equipmentFamilyLabel: '',
  fuelType: 'diesel', canReceiveFuel: true, isActive: true, workUseExcluded: false,
  lastKnownLat:-33.96,lastKnownLng:22.46,lastKnownLocationText:'George',photos: [], documents: [], maintenanceStatuses: [], publicAssetCode: '', plateLabel: '',
  isLicensed: true, licenseRegistrationNumber: 'CAW 35092',
  note: '', createdAtIso: '2026-09-01T00:00:00Z', updatedAtIso: '2026-09-01T00:00:00Z',
}));

async function readActionLayout(page, dialog, choices) {
  const selector = dialog + ' ' + choices;
  await page.waitForSelector(selector, {visible: true});
  const rows = await page.$$eval(selector, elements => elements.map(button => {
    const icon = button.querySelector(':scope > svg');
    const title = button.querySelector(':scope > span > strong');
    const description = button.querySelector(':scope > span > small');
    const font = node => {
      const s = getComputedStyle(node);
      return [s.fontFamily, s.fontSize, s.fontWeight, s.lineHeight];
    };
    const s = getComputedStyle(button);
    return {
      label: title.textContent,
      font: [font(title), font(description)],
      dimensions: [s.paddingLeft, s.columnGap, s.minHeight, getComputedStyle(icon).width, getComputedStyle(icon).height, getComputedStyle(icon).paddingLeft],
      offset: (title.getBoundingClientRect().left - button.getBoundingClientRect().left) * button.offsetWidth / button.getBoundingClientRect().width,
      fits: [button, title, description].every(node => node.scrollWidth <= node.clientWidth + 1),
    };
  }));
  return rows;
}

async function checkUpdateMenuText(page, width, choices = '[data-asset-update-section]', expectedColumns = 2) {
  const layout = await page.$eval('[role="dialog"][aria-label="Update asset"]', (dialog, choices) => {
    const buttons = [...dialog.querySelectorAll(choices)];
    const labels = buttons.flatMap(button => [...button.querySelectorAll('strong, small')]);
    const singleLine = label => {
      const range = document.createRange();
      range.selectNodeContents(label);
      const rects = [...range.getClientRects()].filter(rect => rect.width > 0);
      const bounds = label.getBoundingClientRect();
      if (label.matches('[data-asset-paperwork] small')) {
        return rects.every(rect=>rect.right<=bounds.right+1 && rect.bottom<=bounds.bottom+1);
      }
      return rects.length === 1 && rects[0].right <= bounds.right + 1;
    };
    return {
      widthRem: parseFloat(getComputedStyle(dialog).width) / parseFloat(getComputedStyle(document.documentElement).fontSize),
      columns: getComputedStyle(buttons[0].parentElement).gridTemplateColumns.split(' ').length,
      rows: new Set(buttons.map(button => button.offsetTop)).size,
      choices: buttons.length,
      wrapped: labels.filter(label => !singleLine(label)).map(label => label.textContent),
      overflow: dialog.scrollWidth - dialog.clientWidth,
    };
  }, choices);
  assert.deepEqual(layout.wrapped, [], width + 'px Update asset titles and captions fit on one line');
  assert.ok(layout.overflow <= 1, width + 'px Update asset fits horizontally');
  if (width === 1920) {
    assert.ok(layout.widthRem > 72, 'Update menu is wider than the 72rem editor');
    assert.equal(layout.columns, expectedColumns, 'Menu column count at 106%');
    assert.equal(layout.rows, Math.ceil(layout.choices / expectedColumns), 'Menu row count at 106%');
  }
}

const paperworkProgress = '[role="progressbar"][aria-label="Paperwork progress"]';
const detailsProgress = '[role="progressbar"][aria-label="Asset details progress"]';

async function checkProgress(page, current, reviewed, count = 5, selector = detailsProgress) {
  const state = await page.$eval(selector, element => {
    const lines = [...element.children];
    const widths = lines.map(line => line.getBoundingClientRect().width);
    return {
      position: Number(element.getAttribute('aria-valuenow')),
      count: lines.length,
      current: lines.flatMap((line, index) => line.hasAttribute('data-current') ? [index] : []),
      reviewed: lines.flatMap((line, index) => line.hasAttribute('data-reviewed') ? [index] : []),
      fits: Math.min(...widths) > 0 && Math.max(...widths) - Math.min(...widths) < 1
        && element.scrollWidth <= element.clientWidth + 1,
      text: element.textContent.trim(),
    };
  });
  assert.deepEqual(state, {position: current + 1, count, current: [current], reviewed, fits: true, text: ''});
}

async function openSectionTile(page, topic, section='finance') {
  const board = '[data-'+section+'-overview]';
  const tile = '[data-'+section+'-section="'+topic+'"]';
  await page.waitForSelector(board);
  await page.waitForSelector(tile+':enabled');
  const nextLink = '[data-paperwork-header] button';
  if (await page.$(tile+'[data-next]') && await page.$(nextLink)) await page.click(nextLink);
  else await page.click(tile);
}

async function returnToOverview(page, section='finance') {
  const overview='[data-'+section+'-overview]';
  await page.waitForFunction(board=>document.querySelector(board) || document.querySelector('[data-paperwork-save]:enabled'),{},overview);
  if (!await page.$(overview)) await page.click('[data-paperwork-save]:enabled');
  await page.waitForSelector(overview);
  assert.equal(await page.$('[data-paperwork-overview-back]'),null);

}

// Inspect the checkout directly. Large register files can be absent from code search.
async function checkFormatSources() {
  const consumers = [];
  for (const dir of ['app', 'components']) {
    const files = await fs.readdir(path.join(root, dir), { recursive: true });
    for (const file of files.filter(name => /\.[jt]sx$/.test(name))) {
      const source = await fs.readFile(path.join(root, dir, file), 'utf8');
      const name = dir + '/' + file;
      assert.doesNotMatch(source, /\/brand\/sheet\.png|XLSX workbook|Choose PDF or Excel\./i, name + ' still uses a legacy format chooser');
      const retiredSummary = /<\s*(?:SummaryDialog|PartnerSummary|OwnerSummaryRecord)\b|\bSummaryJumpContext\b|>\s*Summar(?:y|ies)\s*<|(?:action|aria-label|title)\s*=\s*["']summar(?:y|ies)["']|Back to summary\b|What would you like to summarise/i;
      assert.ok(!retiredSummary.test(source), name + ' restores a retired Summary control');
      if (source.includes('<ExportFormatCards')) consumers.push(name);
      if (/['"]xlsx['"]/.test(source) && /['"]pdf['"]/.test(source)) {
        console.log('PDF and Excel source:', name);
      }
    }
  }
  console.log('Shared format card consumers:', consumers.sort().join(', '));
}

async function checkFormatCards(page, dialog, width, name) {
  const grid = dialog + ' [data-export-formats]';
  await page.waitForSelector(grid, { visible: true });
  const cards = await page.$$eval(grid + ' button', nodes => nodes.map(button => ({
    label: button.getAttribute('aria-label'), tone: button.dataset.tone,
    selected: button.getAttribute('aria-pressed'),
    centred: getComputedStyle(button).textAlign === 'center',
    icon: getComputedStyle(button.querySelector('svg')).color,
    background: getComputedStyle(button).backgroundImage,
    fits: button.scrollWidth <= button.clientWidth + 1,
  })));
  assert.deepEqual(cards.map(c => [c.label,c.tone,c.selected]), [
    ['PDF report','red',null], ['Excel workbook','green',null],
  ]);
  assert.ok(cards.every(c => c.centred && c.fits && c.background.includes('gradient')));
  assert.notEqual(cards[0].icon, cards[1].icon);
  assert.notEqual(cards[0].background, cards[1].background);
  await page.screenshot({path:path.join(output, name + '-' + width + '.png')});
  assert.equal(await page.$$eval(dialog + ' button', buttons => buttons.some(b => b.textContent.trim() === 'Next')), false);
  for (const tone of name === 'register-format' ? ['red'] : ['green','red']) {
    await page.$eval(grid + ' [data-tone="' + tone + '"]', b => b.click());
    await page.waitForSelector(grid, {hidden:true});
    await page.waitForSelector(dialog + ' [data-download-primary]');
    await click(page, 'Back');
    await page.waitForSelector(grid);
  }
  console.log('PASS export cards', name, width);
}

const checkRows = require('./assert-menu-rows.cjs');
async function checkRegisterActionDialogs(page, width) {
  const viewport = page.viewport();
  const manage = '[aria-labelledby="asset-manage-title"]';
  const rows = await readActionLayout(page, manage, '[data-manage-actions] > :is(button,a)');
  if (width === 1920) {
    const menu = manage + ' [data-manage-actions]';
    for (const height of [700, 600]) {
      await checkRows(page, menu, width, height, 4);
      const fits = await page.$eval(menu, grid => {
        const cards = [...grid.children].map(card => card.getBoundingClientRect());
        return new Set(cards.map(card => Math.round(card.left))).size === 3
          && cards.every(card => card.top >= 0 && card.bottom <= innerHeight
            && card.left >= 0 && card.right <= innerWidth);
      });
      assert.ok(fits, 'All four Manage rows must fit in three columns at ' + width + 'x' + height);
    }
    await page.setViewport(viewport);
  }
  for (const [action, title, choices, close] of [
    ['suggestValue', 'asset-pricing-title', '[data-manage-action]', 'Close pricing options'],
    ['addMaintenance', 'owner-command-choice-title', '[data-manage-action]', 'Close maintenance choices'],
    ['reports', 'asset-report-title', '[data-download-option]', 'Close report options'],
  ]) {
    await page.$eval(manage + ' [data-manage-action="' + action + '"]', e => e.click());
    rows.push(...await readActionLayout(page, '[aria-labelledby="' + title + '"]', choices));
    if (action === 'reports' && width === 1920) {
      await checkRows(page, '[aria-labelledby="asset-report-title"] [data-download-grid]', width, 700, 3);
      await checkRows(page, '[aria-labelledby="asset-report-title"] [data-download-grid]', width, 600, 2);
      await page.setViewport(viewport);
    }
    if (action === 'reports') {
      await click(page, 'Maintenance report');
      await checkFormatCards(page, '[aria-labelledby="asset-report-title"]', width, 'asset-format');
      await click(page, 'Back');
      await page.waitForSelector('[aria-labelledby="asset-report-title"] [data-download-option]');
    }
    await page.$eval('[aria-label="' + close + '"]', e => e.click());
  }
  await page.$eval(manage + ' [data-manage-action="details"]',e=>e.click());
  rows.push(...await readActionLayout(page, '[role="dialog"][aria-label="Update asset"]', '[data-asset-update-section]'));
  assert.equal(await page.$eval('[data-asset-update-section="3"] small', el=>el.textContent), 'Finance, Insurance, Licence & Accounting');
  await page.$eval('[data-asset-update-section="3"]', button => button.click());
  await page.waitForFunction(() => [...document.querySelectorAll('[role="status"]')].some(status =>
    status.textContent.includes('Opening paperwork') && status.querySelector('i')?.getBoundingClientRect().width > 0));
  const paperworkChoices = '[data-asset-paperwork] [data-manage-action]';
  const paperwork = await readActionLayout(page, '[role="dialog"][aria-label="Update asset"]', paperworkChoices);
  assert.deepEqual(paperwork.map(row => row.label), ['Finance', 'Insurance', 'Licence', 'Accounting']);
  assert.equal(await page.$eval(paperworkChoices + '[data-manage-action="license"] small', node => node.textContent), 'Licensed');
  await checkUpdateMenuText(page, width, paperworkChoices, 2);
  rows.push(...paperwork);
  let referenceType;
  async function checkPaperworkLabels() {
    const labels = await page.$$eval('[data-asset-paperwork] fieldset > :is(label, div):not([data-premium]) > :is(span, label[for]):first-child', elements =>
      elements.filter(el => el.getBoundingClientRect().width).map(el => {
        const css = getComputedStyle(el);
        return {text: el.textContent.trim(), type: [css.fontFamily, css.fontSize, css.fontStyle, css.fontWeight,
          css.lineHeight, css.letterSpacing, css.textTransform, css.color]};
      }));
    for (const label of labels) {
      referenceType ??= label.type;
      assert.deepEqual(label.type, referenceType, width + 'px paperwork label: ' + label.text);
    }
    return labels.map(label => label.text);
  }
  const colours = new Map();
  async function checkPaperworkCards(selector) {
    await page.mouse.move(0, 0);
    const cards = await page.$$eval(selector, buttons => buttons.map(button => {
      const caption = button.querySelector('small');
      const css = getComputedStyle(button);
      const text = getComputedStyle(caption);
      const grid = button.parentElement;
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      // Measure the unscaled grid. A 430px viewport still uses the canonical canvas,
      // and auto-fit includes collapsed 0px tracks in gridTemplateColumns.
      const gap = parseFloat(getComputedStyle(grid).columnGap);
      const columns = new Set(buttons.map(item => item.offsetLeft)).size;
      const expectedColumns = buttons.length > 1 && grid.clientWidth >= 56 * rem + gap ? 2 : 1;
      return { label: button.textContent, choice: button.hasAttribute('aria-pressed'), state: button.dataset.state, fill: [css.backgroundColor, css.backgroundImage],
        columns, expectedColumns, width: button.offsetWidth, minimumWidth: Math.min(grid.clientWidth, 28 * rem),
        height: button.offsetHeight, minimum: 5.75 * rem,
        singleLine: text.whiteSpace === 'nowrap' && caption.offsetHeight <= parseFloat(text.lineHeight) + 1,
        clipped: caption.scrollWidth > caption.clientWidth + 1,
        fullCaption: (caption.title || button.title) === caption.textContent,
        colour: text.color, foreground: css.color };
    }));
    assert.ok(cards.length > 0);
    for (const card of cards) {
      const context = width + 'px ' + card.label;
      assert.ok(card.height + 1 >= card.minimum, context + ' uses the larger button');
      assert.equal(card.columns, card.expectedColumns, context + ' keeps the canonical column count');
      assert.ok(card.width + 1 >= card.minimumWidth, context + ' has room for its caption');
      assert.ok(card.singleLine, context + ' keeps a single caption line');
      assert.equal(card.colour, card.foreground, context + ' has full contrast');
      if (card.clipped) assert.ok(card.fullCaption, context + ' offers the full caption');
      assert.equal(card.clipped, false, context + ' fits without truncation');
      if (card.choice) {
        const selected = card.state === 'complete';
        assert.deepEqual(card.fill, [selected ? 'rgb(25, 94, 71)' : 'rgb(255, 255, 255)', 'none'], context + ' uses the choice palette');
        continue;
      }
      if (colours.has(card.state)) assert.deepEqual(card.fill, colours.get(card.state), context + ' matches its state');
      else colours.set(card.state, card.fill);
    }
    if (cards.some(card => card.choice)) {
      const fills = await page.$$eval(selector, buttons => {
        const root = document.documentElement;
        const previous = root.getAttribute('data-app-theme');
        try {
          root.setAttribute('data-app-theme','dark');
          return buttons.map(button => getComputedStyle(button).backgroundColor);
        } finally {
          if (previous === null) root.removeAttribute('data-app-theme');
          else root.setAttribute('data-app-theme', previous);
        }
      });
      assert.deepEqual(fills, cards.map(card => card.state === 'complete' ? 'rgb(25, 94, 71)' : 'rgb(32, 56, 47)'), width + 'px dark paperwork choices');
    }
  }
  const overviews = [];
  const cardGeometry = el => {
    const dialog = el.closest('[role="dialog"]').getBoundingClientRect();
    const badge = el.querySelector(':scope > span:first-child');
    const style = getComputedStyle(badge);
    return {width: dialog.width, badge: [style.width, style.height, style.borderWidth, style.borderRadius],
      fits: dialog.left >= -1 && dialog.right <= innerWidth + 1};
  };
  for (const section of ['finance', 'insurance', 'license', 'accounting']) {
    assert.equal(await page.$(paperworkProgress), null, 'Paperwork menu has no progress stripes');
    await page.click(`[data-asset-paperwork] [data-manage-action="${section}"]`);
    const tiles = `[data-${section === 'license' ? 'licence' : section}-overview] button[data-state]`;
    await page.waitForSelector(tiles, {visible: true});
    const overviewNav = tiles.split(' button')[0] + ' nav';
    assert.equal(await page.$(overviewNav),null);
    await checkPaperworkCards(tiles);
    await checkPaperworkScroll(page,'[role="dialog"][aria-label="Update asset"]');
    overviews.push(await page.$eval(tiles, cardGeometry));
    const captions = await page.$$eval(tiles + ' small', elements => elements.map(el => {
      const style = getComputedStyle(el);
      return {
        font: [style.fontFamily, style.fontSize, style.fontWeight, style.lineHeight],
        color: style.color, stateColor: getComputedStyle(el.closest('button')).color, opacity: style.opacity,
      };
    }));
    for (const caption of captions) {
      const context = width + 'px ' + section + ' section caption';
      assert.deepEqual(caption.font, paperwork[0].font[1], context + ' matches the Paperwork chooser');
      assert.equal(caption.color, caption.stateColor, context + ' uses the card foreground');
      assert.equal(caption.opacity, '1', context + ' is fully opaque');
    }
    if (section === 'accounting') {
      await openSectionTile(page,'Accounting treatment',section);
      const options='[role=group][aria-label="How is this recorded in your books?"]';
      await page.waitForSelector(options,{visible:true});
      await checkPaperworkCards(options+' button[data-state]');
      const chooser = await page.$eval(options + ' button', cardGeometry);
      for (const overview of overviews) {
        assert.deepEqual(overview.badge, chooser.badge, width + 'px paperwork icons match the accounting chooser');
        assert.ok(overview.fits, width + 'px paperwork dialog fits the viewport');
        if (width === 1920) assert.ok(Math.abs(overview.width - chooser.width) <= 2, 'Paperwork uses the accounting chooser width');
      }
      assert.ok(await page.$eval(options,el=>el.closest('[role=dialog]').querySelector('header p').textContent.trim()));
      await click(page,'Back');
      assert.equal(await page.$(paperworkProgress),null);
      for (const topic of ['Acquisition details','Notes','Documents']) {
        await openSectionTile(page,topic,section);
        await page.waitForSelector('fieldset[aria-label="'+topic+'"]');
        await checkPaperworkLabels();
        await returnToOverview(page,section);
      }
      await click(page,'Back to paperwork');
      await page.waitForSelector(paperworkChoices);
      continue;
    }
    if (section === 'finance' || section === 'insurance') {
      const status = section==='finance' ? 'Finance status' : 'Insurance status';
      await openSectionTile(page,status,section);
      await page.waitForSelector('[role=group][aria-label="'+status+'"]');
      await checkPaperworkCards('[role=group][aria-label="'+status+'"] button[data-state]');
      await click(page,'Back');
      assert.equal(await page.$(paperworkProgress),null);
      if (section==='insurance') {
        await openSectionTile(page,'Usual location',section);
        assert.ok((await checkPaperworkLabels()).includes('Where is it usually stored?'));
        await returnToOverview(page,section);
        await openSectionTile(page,'Policy details',section);
        const policyLayout='[data-insurance-layout="Policy details"]';
        await page.waitForSelector(policyLayout+' [data-premium="policyPremium"]');
        assert.deepEqual(await checkPaperworkLabels(), ['Insurer name','Policy number','Policy start date','Renewal date']);
        const premiumTitle=await page.$eval(policyLayout+' [data-premium] > label',label=>{
          const style=getComputedStyle(label);
          return {text:label.textContent,letterCase:style.textTransform,size:parseFloat(style.fontSize),weight:Number(style.fontWeight)};
        });
        assert.equal(premiumTitle.text,'Total policy premium');
        assert.equal(premiumTitle.letterCase,'none');
        assert.ok(premiumTitle.size>parseFloat(referenceType[1]) && premiumTitle.weight>=700);
        assert.ok(await page.$eval(policyLayout, fields => {
          const premium=fields.querySelector('[data-premium="policyPremium"]').getBoundingClientRect();
          const grid=fields.getBoundingClientRect();
          return Math.abs(premium.left-grid.left)<2 && Math.abs(premium.right-grid.right)<2;
        }), 'Policy premium spans the form');
        await returnToOverview(page,section);
        await openSectionTile(page,'Documents',section);
        assert.equal(await page.$eval('[data-asset-paperwork] fieldset button',el=>el.textContent),'Browse files');
        await returnToOverview(page,section);
      }
      await click(page,'Back to paperwork');
      await page.waitForSelector(paperworkChoices);
      continue;
    }
    await openSectionTile(page,'Licence status','licence');
    const options = '[role=group][aria-label="Licence status"]';
    await page.waitForSelector(options);
    await checkPaperworkCards(options+' button[data-state]');
    assert.ok(await page.$eval(options,el=>el.closest('[role=dialog]').querySelector('header p').textContent.trim()));
    assert.ok(await page.$$eval(options+' button',buttons=>buttons.every(el=>el.querySelector('small')?.textContent)));
    await click(page,'Back');
    for (const topic of ['Licence details','Notes','Documents']) {
      await openSectionTile(page,topic,'licence');
      await page.waitForSelector('fieldset[aria-label="'+topic+'"]');
      await checkPaperworkLabels();
      if (topic==='Documents') assert.equal(await page.$eval('fieldset[aria-label="Documents"] button',el=>el.textContent),'Browse files');
      await returnToOverview(page,'licence');
    }
    await click(page,'Back to paperwork');
    await page.waitForSelector(paperworkChoices, {visible:true});
  }
  assert.equal(new Set(Array.from(colours.values(), fill=>JSON.stringify(fill))).size,colours.size,'Each paperwork state has a distinct fill');
  assert.deepEqual(await page.$$eval('[role=dialog][aria-label="Update asset"] > :last-child button', buttons =>
    buttons.map(b=>b.textContent.trim())), ['Back to asset menu'], 'One unambiguous paperwork footer action');
  await click(page,'Back to asset menu');
  await page.waitForSelector('[data-asset-update-section="2"]');
  const reference = rows.find(row => row.label === 'Manage values');
  for (const row of rows) {
    const message = width + 'px, ' + row.label;
    assert.deepEqual(row.font, reference.font, message + ' type');
    assert.deepEqual(row.dimensions, reference.dimensions, message + ' geometry');
    assert.ok(Math.abs(row.offset - reference.offset) <= 2, message + ' text alignment ' + row.offset + ' vs ' + reference.offset);
    assert.ok(row.fits, message + ' text fits');
  }
  console.log('PASS six register action dialogs at ' + width + 'px');
}

async function checkChangeFooter(page, label) {
  const footer = 'section[role="dialog"] footer:has([data-step-action="primary"])';
  await page.waitForSelector(footer + ' [data-step-action="back"]', {visible: true});
  const buttons = await page.$$eval(footer + ' button', elements => elements.map(el => {
    const rect = el.getBoundingClientRect();
    return {text: el.textContent.trim(), x: rect.x, y: rect.y, right: rect.right, width: rect.width, height: rect.height};
  }));
  assert.deepEqual(buttons.map(b => b.text), ['Back', label]);
  const [back, primary] = buttons;
  assert.ok(Math.abs(back.width - primary.width) <= 1 && Math.abs(back.height - primary.height) <= 1);
  assert.ok(Math.abs(back.y - primary.y) <= 1 && primary.x > back.right && primary.x - back.right < primary.width / 3);
}

async function checkPaperworkScroll(page, selector) {
  const result = await page.$eval(selector, dialog => {
    const box = dialog.getBoundingClientRect();
    const body = dialog.querySelector('[data-asset-choice-list], [class*="pagedBody"]');
    if (!body) return 'Missing scrolling content';
    if (box.top < -2 || box.bottom > innerHeight+2 || box.left < -2 || box.right > innerWidth+2) return 'Dialog outside viewport';
    if (body.scrollWidth > body.clientWidth+2) return 'Horizontal overflow';
    const footer = dialog.lastElementChild;
    const before = footer.getBoundingClientRect().top;
    const limit = body.scrollHeight-body.clientHeight;
    if (limit>2) {
      if (!['scroll','auto'].includes(getComputedStyle(body).overflowY)) return 'Content cannot scroll';
      if (parseFloat(getComputedStyle(body,'::-webkit-scrollbar').width)<16) return 'Scrollbar is too thin';
      body.scrollTop = limit;
      const reached = Math.abs(body.scrollTop-limit)<2;
      body.scrollTop = 0;
      if (!reached || Math.abs(footer.getBoundingClientRect().top-before)>1) return 'Cannot scroll independently to last item';
    }
    return null;
  });
  assert.equal(result,null,selector);
}

async function checkInsuredValueSave(page) {
  const values = '[data-details-page="values"]';
  const input = values + ' [data-details-section="values"] input[inputmode="decimal"]';
  const action = '[data-keyboard-action][form="manual-asset-step-form"]';
  await page.type(input, '10000');
  await page.waitForFunction(selector => document.querySelector(selector)?.textContent === 'Save', {}, action);
  await click(page, 'Save');
  await page.waitForFunction(() => [...document.querySelectorAll('[role=status]')].some(el => el.textContent === 'Could not save changes'));
  assert.equal(await page.$eval(input, el => el.value), '10 000');
  await click(page, 'Save');
  await page.waitForFunction(selector => document.querySelector(selector)?.textContent === 'Next', {}, action);
  assert.equal(await page.$eval(input, el => el.value), '10 000');
  assert.ok(await page.$$eval('[role=status]', statuses => statuses.some(el => el.textContent === 'Saved')));
}

async function click(page, text) {
 await page.waitForFunction(text => {
   const roots=[...document.querySelectorAll('[role="dialog"], [data-download-dialog="true"]')].filter(e=>e.getBoundingClientRect().width);
   return [...(roots.at(-1)||document).querySelectorAll('button')].some(e=>e.textContent.trim().startsWith(text)&&!e.disabled&&Object.keys(e).some(key=>key.startsWith('__reactProps$')));
 }, {timeout:15000}, text);
 await page.evaluate(text => {
   const roots = [...document.querySelectorAll('[role="dialog"], [data-download-dialog="true"]')].filter(e=>e.getBoundingClientRect().width);
   const root = roots.at(-1) || document;
   const button = [...root.querySelectorAll('button')].find(e=>e.textContent.trim().startsWith(text));
   if(!button) throw new Error(`Missing button ${text}`);
   button.click();
 }, text);
 await delay(250);
}
(async () => {
  let server, browser, fixtureCreated = false;
  try {
    await checkFormatSources();
    await fs.mkdir(fixture); // Refuse to overwrite an existing route.
    fixtureCreated = true;
    await fs.writeFile(path.join(fixture, 'page.tsx'), "import Register from '../asset-register/asset-register-client'; export default function Page(){return <Register/>}");
    server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '-p', '3036'], {
      cwd: root, stdio: ['ignore', 'pipe', 'pipe'], env: process.env,
    });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Next.js startup timed out')), 60000);
      server.stdout.on('data', data => { if (data.toString().includes('Ready in')) { clearTimeout(timer); resolve(); } });
      server.stderr.on('data', () => {});
      server.once('error', reject);
      server.once('exit', code => reject(new Error(`Next.js exited: ${code}`)));
    });
    await fs.mkdir(output, { recursive: true });
    browser = await puppeteer.launch({
      executablePath: process.env.REPORT_BROWSER_PATH || await chromium.executablePath(),
      args: chromium.args.filter(arg => !['--single-process', '--hide-scrollbars'].includes(arg)),
      ignoreDefaultArgs: ['--hide-scrollbars'], headless: true, pipe: true,
    });
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    let combined = false;
    let empty = false;
    const registers = [
      {id:'farm',businessName:'Farm equipment',assetCount:25,totalValue:7500000},
      {id:'transport',businessName:'Transport',assetCount:8,totalValue:1200000},
    ];
    const mutations = [];
    let rejectFirstValueSave = true;
    let movementConfirmed = true;
    const financeWrites = [];
    const financeAnswers = {};
    const repayments={version:'r1',shared:false,needsFacility:false,firstDueConfirmed:true,agreed:null,
      statement:{amount:'50000',day:'2026-01-01'},plan:{original:'',start:'',end:'',term:'',rate:'0',balloon:'',balloonDate:'',
        due:'2026-12-31',dated:[],description:'',instalment:'5000',frequency:'Annually',revolving:false}};
    let insuranceAnswers = {insuranceStatus:'Insured',...siteContext(assets[0],'')};
    let insuranceVersion = '';
    let licenceAnswers = {licenseStatus:'Licensed',licenseRegistrationNumber:assets[0].licenseRegistrationNumber};
    let licenceVersion = '';
    let rejectAccountingSave=false;
    let rejectCoverSave=false;
    const sharedPlan={...repayments.plan,original:'',rate:'',due:'',frequency:'',instalment:'',term:''};
    let facilityFixture={id:'',members:['1'],version:'test',balance:'0',day:''};
    const bookHistory = new Map();
    let accountingAnswers = {available:'2026-12-01',treatment:'Fixed asset',depreciates:'Yes',method:'Straight-line',disposition:'Held'};
    const {buildFinanceSpecsUpdate} = require('../tests/helpers/load-ts.cjs')('lib/shared-asset-status-input.ts');
    await page.setRequestInterception(true);
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.pathname.startsWith('/api/')) {
        if (request.method()==='GET' && /^\/api\/asset-register\/[^/]+\/claims$/.test(url.pathname)) {
          return request.respond({contentType:'application/json',body:JSON.stringify({claims:[],confirmed:null,revision:0})});
        }
        if(request.method() !== 'GET') mutations.push(request.method()+' '+url.pathname);
        if (request.method() === 'PUT' && url.pathname === '/api/asset-register') {
          if (rejectFirstValueSave) {
            rejectFirstValueSave = false;
            return request.respond({status:503, contentType:'application/json', body:JSON.stringify({error:'Try saving again.'})});
          }
          const changes = JSON.parse(request.postData());
          assert.equal(changes.specsJson.insuredScheduleAmount, '10000');
          return request.respond({contentType:'application/json', body:JSON.stringify({ok:true, item:{...assets[0], ...changes}})});
        }
        if (request.method() === 'PATCH' && url.pathname === '/api/asset-register/status') {
          const patch = JSON.parse(request.postData());
          financeWrites.push(patch);
          if (Object.hasOwn(patch,'financeBalloonPaymentExVat')) {
            repayments.plan.balloon=String(patch.financeBalloonPaymentExVat ?? '');
          }
          if (patch.facility) {
            if (patch.facility.version!==facilityFixture.version) return request.respond({status:409,body:'{"error":"Facility version changed"}'});
            if (patch.facility.agreementOnly) assert.deepEqual(patch.facility.members,facilityFixture.members);
            if (!repayments.shared) Object.assign(repayments,{shared:true,plan:{...sharedPlan}});
            facilityFixture={...facilityFixture,...patch.facility,id:'facility-1',version:facilityFixture.version+'-next'};
          }
          Object.assign(assets[0].specsJson, buildFinanceSpecsUpdate(patch, patch.financeStatus));
          return request.respond({contentType:'application/json',body:JSON.stringify({ok:true,item:assets[0]})});
        }
        if (request.method() === 'GET' && url.pathname === '/api/asset-register/status') {
          return request.respond({contentType:'application/json',body:JSON.stringify({...facilityFixture,repayments:{...repayments,
            shared:true,needsFacility:!facilityFixture.id,plan:repayments.shared ? repayments.plan : sharedPlan,
            statement:{amount:facilityFixture.balance,day:facilityFixture.day}}})});
        }
        if (request.method() === 'PUT' && url.pathname === '/api/asset-register/1/paperwork' && url.searchParams.get('section') === 'accounting') {
          const patch = JSON.parse(request.postData()).answers;
          if (rejectAccountingSave) {
            rejectAccountingSave=false;
            return request.respond({status:503,contentType:'application/json',body:JSON.stringify({error:'Unable to save this note. Try again.'})});
          }
          if (patch.treatment && patch.treatment !== accountingAnswers.treatment) accountingAnswers.depreciates='';
          Object.assign(accountingAnswers,patch);
          if (patch.bookDate && patch.carrying) bookHistory.set(patch.bookDate,
            Object.fromEntries(['bookDate','carrying','accumulated','carryingVat','accumulatedVat'].map(key=>[key,patch[key]])));
          return request.respond({contentType:'application/json',body:JSON.stringify({answers:accountingAnswers,version:'updated'})});
        }
        if (request.method() === 'PUT' && url.pathname === '/api/asset-register/1/paperwork' && url.searchParams.get('section') === 'license') {
          Object.assign(licenceAnswers,JSON.parse(request.postData()).answers);
          licenceVersion=String(Number(licenceVersion)+1);
          return request.respond({contentType:'application/json',body:JSON.stringify({answers:licenceAnswers,version:licenceVersion})});
        }
        if (request.method() === 'PUT' && url.pathname === '/api/asset-register/1/paperwork' && url.searchParams.get('section') === 'insurance') {
          const patch=JSON.parse(request.postData()).answers;
          if (rejectCoverSave && patch.coverTerms) {
            rejectCoverSave=false;
            return request.respond({status:503,contentType:'application/json',body:JSON.stringify({error:'Could not save cover terms.'})});
          }
          Object.assign(insuranceAnswers,patch);
          const members=JSON.parse(request.postData()).membership;
          if (members) insuranceAnswers.groupAssetIds=members.ids.join(',');
          if (patch.insuranceStatus) assets[0].specsJson.insuranceStatus=patch.insuranceStatus;
          insuranceVersion = String(Number(insuranceVersion)+1);
          return request.respond({contentType:'application/json',body:JSON.stringify({answers:insuranceAnswers,version:insuranceVersion})});
        }
        if (request.method() === 'PUT' && url.pathname === '/api/asset-register/1/paperwork' && url.searchParams.get('section') === 'finance') {
          const body=JSON.parse(request.postData());
          if (body.repaymentAction) {
            const action=body.repaymentAction;
            if (action.kind==='agree') repayments.agreed={day:action.day,amount:action.amount};
            if (action.kind==='clearAgreement') repayments.agreed=null;
            if (action.kind==='statement' || action.kind==='agree') {
              const entry=action.kind==='agree' ? repayments.agreed : action.statement;
              repayments.statement=entry;
              if (repayments.shared) Object.assign(facilityFixture,{balance:entry.amount,day:entry.day});
              else {
                assets[0].specsJson.financeCurrentOutstandingExVat=Number(entry.amount);
                financeAnswers.balanceDate=entry.day;
              }
            }
            if (action.kind==='schedule') repayments.plan=action.plan;
            return request.respond({contentType:'application/json',body:JSON.stringify({answers:financeAnswers,repayments,item:assets[0],version:'updated'})});
          }
          const patch = body.answers;
          Object.assign(financeAnswers,patch);
          if (patch.released) financeAnswers.pledged = 'No';
          return request.respond({contentType:'application/json',body:JSON.stringify({answers:financeAnswers,repayments,version:'updated'})});
        }
        if (request.method() === 'GET' && url.pathname === '/api/asset-register/1/paperwork') {
          if (url.searchParams.has('bookDate')) return request.respond({contentType:'application/json',
            body:JSON.stringify({figures:bookHistory.get(url.searchParams.get('bookDate')) || null})});
          repayments.shared=assets[0].specsJson.financeType==='bulk_group';
          repayments.needsFacility=repayments.shared && !facilityFixture.id;
          repayments.statement=repayments.shared ? {amount:facilityFixture.balance,day:facilityFixture.day} :
            {amount:String(assets[0].specsJson.financeCurrentOutstandingExVat ?? ''),day:financeAnswers.balanceDate || ''};
          const answers = {license:licenceAnswers, insurance: insuranceAnswers,
            accounting: accountingAnswers, finance: financeAnswers}[url.searchParams.get('section')];
          return request.respond({contentType: 'application/json', body: JSON.stringify({answers, repayments:url.searchParams.get('section')==='finance' ? repayments : undefined, version:url.searchParams.get('section')==='insurance' ? insuranceVersion : url.searchParams.get('section')==='license' ? licenceVersion : 'test'})});
        }
        if (request.method() === 'GET' && url.pathname === '/api/asset-register/1/usual-site') {
          return request.respond({contentType:'application/json',body:JSON.stringify(siteContext(assets[0],''))});
        }
        if (url.pathname.endsWith('/tracking') && url.searchParams.get('view') === 'movement') {
          return request.respond({status:200,contentType:'application/json',body:JSON.stringify({confirmed:movementConfirmed,fixedLocation:false,hasTracker:false})});
        }
        const body = url.pathname.endsWith('/tracking') ? (request.method()==='POST' ? {code:'ABCD-EF01-2345-6789',expiresInMinutes:15} : {device:null,assetTitle:assets[0].title}) : {asset:assets[0],ok:true,signedIn:true,user:{id:'test',accountType:'owner'},
          profile:{userId:'test',accountType:'owner',name:'Test owner'},
          items:empty?[]:assets,assets:empty?[]:assets,groups:[],
          register:empty?null:combined?{id:'__combined_asset_registers__',businessName:'Combined'}:registers[0],
          registers:empty?[]:registers};
        return request.respond({status:200,contentType:'application/json',body:JSON.stringify(body)});
      }
      if(request.resourceType()==='media') return request.abort();
      return request.continue();
    });
    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(window,'outerWidth',{get:()=>innerWidth});
      localStorage.setItem('aim4price.website-canvas.v2.intro','seen');
    });
    for(const {width,kind} of [{width:1920,kind:'vehicle'},{width:1536,kind:'vehicle'},{width:1366,kind:'vehicle'},{width:430,kind:'vehicle'},{width:1366,kind:'manual'},{width:1366,kind:'property'},{width:1366,kind:'stock'}]) {
      assets[0].kind=kind;
      assets[0].equipmentFamilyLabel = kind === 'manual' ? 'Tractors' : '';
      assets[0].specsJson = kind === 'stock' ? {stockAssetSubtype:'parts_spares'} : kind === 'property' ? {propertyAssetSubtype:'building_structure',propertySize:'450 m²'} : {};
      if (width === 1920) {
        assets[0].photos = Array.from({length: 7}, (_, index) => '/brand/home-asset-hilux.webp?photo=' + (index + 1));
        assets[0].documents = Array.from({length: 5}, (_, i) => ({
          id: 'manual-' + i, url: '/manual-' + i + '.pdf', fileName: 'Manual ' + (i + 1) + '.pdf',
        }));
      }
      const sections=['identity','classification','condition','values','notes'];
      await page.setViewport({width,height:width===1536?696:width===1366?768:width===1920?870:900,deviceScaleFactor:width===1536?1.25:1});
      await page.goto('http://localhost:3036/compact-details-validation?registerId=farm',{waitUntil:'networkidle2',timeout:120000});
      await page.waitForSelector('#asset-card-1 [data-tooltip="Manage asset"]');
      if (width === 1920 || width === 430) {
        const vat = '[aria-label="VAT display for all asset values"]';
        for (const mode of ['excluding', 'including']) {
          assert.equal(await page.$eval(vat, el => el.closest('[data-tooltip]')?.dataset.tooltip), 'Show asset values ' + mode + ' VAT');
          await page.click(vat);
        }
        await page.$eval('button[data-tooltip="Download all or selected assets as Excel or PDF."]', b => b.click());
        await page.waitForSelector('#register-scope-title');
        assert.deepEqual(await page.$$eval('[role="dialog"] button strong', labels => labels.map(n => n.textContent)), ['All Assets', 'Specific Asset']);
        await page.click('[role="dialog"] button[data-tone="outside"]');
        await page.waitForSelector('#register-specific-title');
        assert.equal(await page.$eval('#register-specific-title', el => el.textContent), 'Choose Saved Asset');
        const picker = '[aria-labelledby="register-specific-title"]';
        assert.equal(await page.$eval(picker, el => getComputedStyle(el).getPropertyValue('--asset-picker-max-width').trim()), '62rem');
        assert.ok(await page.$(picker + ' [data-asset-choice-value] [data-asset-choose-icon]'));
        assert.match(await page.$eval(picker + ' [data-asset-choice-secondary]', el => el.textContent), /atASSET/);
        await page.type('[aria-labelledby="register-specific-title"] input', 'Vehicle 23');
        assert.equal(await page.$eval('[data-asset-choice-row="true"] strong', el => el.textContent), 'Vehicle 23');
        await page.click('[data-asset-choice-row="true"]');
        await page.waitForSelector('[role="dialog"] button[data-tone="owner"]');
        await page.$eval('[role="dialog"] button[data-tone="owner"]', b => b.click());
        await checkFormatCards(page, '#compact-register-export', width, 'register-format');
        await click(page, 'Cancel');
        await page.waitForSelector('#compact-register-export', {hidden:true});
      }
      if(width===1920||width===1536) {
        await page.click('[aria-label="Zoom in"]');
        await page.waitForSelector('#website-zoom-slider',{visible:true});
        await page.$eval('#website-zoom-slider',e=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'106');e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));});
        await page.click('[aria-label="Close page size"]');
        await page.waitForFunction(()=>Number(document.querySelector('[data-website-canvas]')?.dataset.websiteScale)===1.06);
      }
      if (width === 1920) {
        const card = '#asset-card-1';
        const photoStage = card + ' [aria-label="Open photo viewer"]';
        await page.click(card + ' [aria-label="Open Asset"]');
        await page.$eval('[data-asset-return-action="detail-year"]', button => button.click());
        await page.waitForSelector('[data-details-page="condition"]');
        await checkProgress(page, 2, []);
        await page.click('[aria-label="Close asset form"]');
        await page.click(photoStage);
        await page.click('[role="dialog"] [aria-label="Show previous photo"]');
        await click(page, 'Edit photos');
        await page.waitForSelector('[data-asset-media]');
        assert.equal(await page.$eval('[data-asset-media] li:focus img', img => img.getAttribute('src')), assets[0].photos[6]);
        assert.equal(await page.$$eval('[aria-label="Asset photos"] li', items => items.length), 6);
        assert.match(await page.$eval('[aria-label="Photos pages"]', el => el.textContent), /2–7 of 7/);
        assert.equal(await page.$('[data-asset-update-section], [data-details-page]'), null);
        await page.screenshot({path: path.join(output, 'edit-seventh-photo.png')});
        const photoBack = '[aria-label="Back to previous photos"]';
        const photoNext = '[aria-label="Next photos"]';
        assert.equal(await page.$eval(photoNext, button => button.disabled), true);
        await page.focus(photoBack);
        await page.keyboard.press('Enter');
        await page.waitForSelector(photoBack + ':disabled');
        assert.equal(await page.$eval('[aria-label="Photos pages"] [role="status"]', el => el.textContent), 'Showing 1–6 of 7');
        await page.click(photoNext);
        await page.waitForSelector(photoNext + ':disabled');
        assert.equal(await page.$eval('[aria-label="Asset photos"] li:last-child img', img => img.getAttribute('src')), assets[0].photos[6]);
        await click(page, 'Documents');
        await page.click('[aria-label="Next documents"]');
        await page.waitForSelector('[aria-label="Next documents"]:disabled');
        assert.equal(await page.$$eval('[aria-label="Asset documents"] li', rows => rows.length), 1);
        await page.click('[aria-label="Back to previous documents"]');
        await page.waitForSelector('[aria-label="Back to previous documents"]:disabled');
        assert.equal(await page.$$eval('[aria-label="Asset documents"] li', rows => rows.length), 4);
        await click(page, 'Done');
        await page.waitForFunction(selector => document.activeElement === document.querySelector(selector), {}, photoStage);
        assert.equal(await page.$('[role="dialog"]'), null);
      }
      await page.$eval('#asset-card-1 [data-tooltip="Manage asset"]',e=>e.click());
      await page.waitForSelector('[data-manage-action="details"]');
      const [manageChoice] = await readActionLayout(page, '[aria-labelledby="asset-manage-title"]', '[data-manage-action="details"]');
      if (width === 1920 || width === 430) await checkRegisterActionDialogs(page, width);
      else await page.$eval('[data-manage-action="details"]',e=>e.click());
      await page.waitForSelector('[data-asset-update-section="2"]');
      await checkUpdateMenuText(page, width);
      assert.equal(await page.$(detailsProgress), null);
      assert.deepEqual(await page.$$eval('[data-asset-update-section] strong', labels => labels.map(el => el.textContent)),
        ['Asset details', 'Paperwork', 'Documents & photos', 'Advanced settings']);
      await page.$eval('[data-asset-update-section="2"]',e=>e.click());
      const classification = '[data-asset-classification]';
      const changeType = classification + ' button';
      await page.waitForSelector(changeType, {visible:true});
      assert.equal(await page.$eval(changeType, button => button.textContent.trim()), 'Change type');
      const labels = await page.$$eval(classification + ' dt', terms => terms.map(term => term.textContent));
      assert.deepEqual(labels, kind === 'manual' ? ['Asset type', 'Family'] : ['Asset type']);
      if (kind === 'manual') assert.equal(await page.$eval(classification + ' dl > div:last-child dd', item => item.textContent), 'Tractors');
      await page.click(changeType);
      await page.waitForSelector('#change-method-title');
      assert.equal(await page.$('[data-details-page]'), null);
      assert.match(await page.$eval('[href*="conversion=change-asset-type"]', link => link.href), /convertAssetId=1/);
      await click(page, 'Back');
      await page.waitForFunction(selector => document.activeElement?.matches(selector), {}, changeType);
      // The browser-zoom case targets the tracking dialog; Details retains its existing viewport matrix.
      if(width!==1536) {
      for(const section of sections) {
        await page.waitForSelector(`[data-details-page="${section}"]`);
        const index = sections.indexOf(section);
        await checkProgress(page, index, sections.slice(0, index).map((_, i) => i));
        assert.equal(Boolean(await page.$(classification)), section === 'identity', 'Classification on ' + section);
        if (section === 'classification' && width === 1920) {
          await page.click('[data-details-section="classification"] button[aria-label^="How is the asset used?"]');
          await page.waitForSelector('button[aria-pressed][title="Business"]', {visible:true});
          await page.keyboard.press('Escape');
          await page.waitForSelector('button[aria-pressed][title="Business"]', {hidden:true});
        }
        if (section === 'classification' && kind === 'property') {
          const fields = '[data-details-page="classification"] [data-asset-kind="property"]';
          const buttons = await page.$$eval(fields + ' button', nodes => nodes.map(node => node.getAttribute('aria-label')));
          assert.equal(buttons.length, 3, 'Only the property type, use and interest choices are shown');
          assert.ok(buttons.some(label => label?.startsWith('What kind of property')));
          assert.ok(buttons.some(label => label?.startsWith('How is the asset used')));
          assert.ok(buttons.some(label => label?.startsWith('What is your interest')));
        }
        if(section === 'condition' && kind === 'property') {
          await page.click('[aria-label="Hectares"]');
          assert.equal(await page.$eval('input[name="propertySize"]', input=>input.value),'0.045 ha');
          await page.click('[aria-label="Square metres"]');
          assert.equal(await page.$eval('input[name="propertySize"]', input=>input.value),'450 m²');
          await page.click('[data-details-section="condition"] [data-asset-detail-edit-target="condition"] button');
          await page.waitForSelector('button[title="Poor"]',{visible:true});
          await page.keyboard.press('Escape');
        }
        if (section === 'values') {
          const cards = await page.$$eval('[data-details-section="values"] > div', fields => fields.map(field => {
            const style = getComputedStyle(field);
            return [style.borderTopStyle, style.borderTopWidth, style.borderRadius, style.padding];
          }));
          assert.equal(cards[0][0], 'solid');
          assert.deepEqual(cards.at(-1), cards[0], 'Insured value uses the same box as current value');
          assert.ok(await page.$$eval('[data-details-section="values"] > div', fields=>fields.every(field=>{
            const bar=field.querySelector('[class*=loanRow]');
            const amount=bar?.querySelector('[class*=loanAmount]'), vat=bar?.querySelector('[role=switch]');
            if (!amount || !vat || field.querySelector('select')) return false;
            const box=bar.getBoundingClientRect(), control=vat.getBoundingClientRect();
            return control.left>=box.left-1 && control.right<=box.right+1 && control.bottom<=box.bottom+1;
          })), 'Every value has its own VAT switch inside the amount bar');
          const fills = await page.$$eval('[data-details-section="values"] [class*=loanAmount] > :is(input,button)', entries =>
            entries.map(entry => getComputedStyle(entry).backgroundColor));
          assert.deepEqual(fills, cards.map(() => 'rgba(0, 0, 0, 0)'), 'The amount boxes have no separate fill behind the figure');
          if (width === 1920) await checkInsuredValueSave(page);
        }
        if(section === 'condition' && kind === 'stock') {
          await page.click('[data-details-section="condition"] [data-asset-detail-edit-target="condition"] button');
          await page.waitForSelector('button[title="New"]',{visible:true});
          await page.keyboard.press('Escape');
        }
        const fits=await page.$eval('[role="dialog"][aria-label="Update asset"]',dialog=>{
          const r=dialog.getBoundingClientRect();
          const scrollers=[dialog,...dialog.querySelectorAll('div')].filter(e=>e.getBoundingClientRect().width&&['auto','scroll'].includes(getComputedStyle(e).overflowY));
          return {bottom:r.bottom,height:innerHeight,horizontal:dialog.scrollWidth-dialog.clientWidth,overflow:Math.max(0,...scrollers.map(e=>e.scrollHeight-e.clientHeight))};
        });
        await page.screenshot({path:path.join(output,section+'-'+kind+'-'+width+'.png')});
        assert(fits.horizontal<=2 && fits.overflow<=2 && fits.bottom<=fits.height+2,'Details fit '+section+' '+width+' '+JSON.stringify(fits));
        assert.equal(await page.$eval('html',e=>getComputedStyle(e).overflowY),'hidden','No page scrollbar behind the modal');
        if(section!=='notes')await click(page,'Next');
      }
      for (const section of sections.slice(0, -1).reverse()) {
        await click(page, 'Back');
        await page.waitForSelector(`[data-details-page="${section}"]`);
        await checkProgress(page, sections.indexOf(section), [0, 1, 2, 3]);
      }
      }
      assert.equal(await page.$eval('[data-details-section="identity"] input',e=>e.value),'Vehicle 01');
      assert.equal(await page.$('[data-details-page] [data-asset-update-section="advanced"], [aria-label="Advanced asset settings"]'), null);
      await page.click('[aria-label="Back to update asset menu"]');
      const advanced = '[data-asset-update-section="advanced"]';
      await page.click(advanced);
      await page.waitForSelector('#asset-settings-title');
      assert.equal(await page.$('[role="dialog"][aria-label="Update asset"]'), null);
      await page.keyboard.press('Escape');
      await page.waitForFunction(selector => document.activeElement?.matches(selector), {}, advanced);
      await page.keyboard.press('Enter');
      await page.waitForSelector('[data-settings-action="location"]');
      const settings = await readActionLayout(page, '[aria-labelledby="asset-settings-title"]', '[data-settings-action]');
      for (const card of settings) {
        assert.ok(card.fits, 'Advanced settings text overflows on ' + card.label);
        assert.deepEqual(card.dimensions, manageChoice.dimensions, 'Advanced settings uses Manage card sizing');
      }
      assert.deepEqual(await page.$$eval('[data-settings-action] :is(strong, small)', labels => labels.filter(label => {
        const range = document.createRange();
        range.selectNodeContents(label);
        return range.getClientRects().length !== 1;
      }).map(label => label.textContent)), [], 'Advanced settings labels fit on one line');
      if (kind === 'stock') {
        await page.click('[data-settings-action="type"]');
        await page.waitForSelector('#change-method-title');
        assert.match(await page.$eval('[href*="conversion=change-asset-type"]', el => el.href), /convertAssetId=1/);
        await click(page, 'Manual Value');
        const group = '[role="group"][aria-label="Choose asset category"]';
        await page.waitForSelector(group);
        assert.equal(await page.$$eval(group + ' button', buttons => buttons.length), 9);
        assert.equal(await page.$eval(group + ' [aria-pressed="true"]', button => button.title), 'Stock');
        await page.click(group + ' [title="Livestock"]');
        assert.equal(await page.$eval(group + ' [aria-pressed="true"]', button => button.title), 'Livestock');
        await page.waitForFunction(selector => getComputedStyle(document.querySelector(selector + ' [aria-pressed="true"]')).backgroundColor === 'rgb(24, 94, 71)', {}, group);
        await checkChangeFooter(page, 'Next');
        await click(page, 'Next');
        await checkChangeFooter(page, 'Save changes');
        await click(page, 'Back');
        await page.waitForSelector(group);
        await click(page, 'Back');
        await page.waitForSelector('#change-method-title');
        await click(page, 'Back');
        await page.waitForSelector('[data-settings-action="location"]');
      }
      if (kind === 'vehicle') {
        movementConfirmed = false;
        await page.click('[data-settings-action="location"]');
        await page.waitForSelector('[data-location-view="movement"]');
        const back = '[aria-labelledby="asset-settings-title"] > footer button';
        const aligned = await page.$eval(back, button => {
          const options = button.closest('[role="dialog"]').querySelector('[aria-label="Asset movement"]').getBoundingClientRect();
          const bounds = button.getBoundingClientRect();
          return bounds.top >= options.bottom && Math.abs(bounds.right - options.right) <= 3;
        });
        assert(aligned, 'Advanced settings places Back below the movement choices on the right');
        await page.click(back);
        movementConfirmed = true;
      }
      await page.click('[data-settings-action="location"]');
      if (kind === 'property') {
        await page.waitForSelector('[data-location-action="position"]');
        assert.equal(await page.$('[data-location-action="tracking"], [aria-label="Change asset movement"]'), null);
        continue;
      }
      await click(page,'Set up tracking');
      await page.waitForSelector('[data-tracking-options="choice"]');
      const backs=await page.$$eval('[aria-labelledby="asset-settings-title"] button',els=>els.filter(e=>e.getBoundingClientRect().width&&/^Back/.test(e.textContent.trim())).length);
      assert.equal(backs,1,'One back action in the register tracking chooser');
      await page.screenshot({path:path.join(output,'tracking-'+width+'.png')});
      if(kind==='vehicle') {
        async function checkTracking(stage) {
          await delay(600); // Also catch unintended smooth scrolling after code creation.
          const geometry=await page.evaluate(()=>{
            const dialog=[...document.querySelectorAll('[role="dialog"]')].filter(e=>e.getBoundingClientRect().width).at(-1);
            const box=dialog.getBoundingClientRect(), header=dialog.firstElementChild.getBoundingClientRect();
            const step=dialog.querySelector('[data-tracker-step]');
            const scrollers=[dialog,...dialog.querySelectorAll('div')].filter(e=>e.getBoundingClientRect().width&&['auto','scroll'].includes(getComputedStyle(e).overflowY));
            return {top:box.top,bottom:box.bottom,height:innerHeight,horizontal:dialog.scrollWidth-dialog.clientWidth,overflow:Math.max(0,...scrollers.map(e=>e.scrollHeight-e.clientHeight)),scrollTop:Math.max(0,...scrollers.map(e=>e.scrollTop)),headingVisible:!step||step.getBoundingClientRect().top>=header.bottom};
          });
          await page.screenshot({path:path.join(output,stage+'-'+width+'.png')});
          assert(geometry.overflow<=2&&geometry.horizontal<=2&&geometry.top>=-2&&geometry.bottom<=geometry.height+2,stage+' fits '+JSON.stringify(geometry));
          assert(geometry.headingVisible&&geometry.scrollTop<=2,stage+' keeps its heading visible '+JSON.stringify(geometry));
        }
        await click(page,'Use a tracking phone');await checkTracking('prepare');
        await click(page,'Next');await checkTracking('install');
        await click(page,'Share app link');await page.waitForSelector('[data-tracker-install]');await checkTracking('share-install');
        await page.click('[aria-label="Close Install Tracker"]');await checkTracking('install-return');
        await click(page,'Next');await checkTracking('connect');
        await page.waitForSelector('[data-tracker-pairing]');await checkTracking('pairing');
        assert.equal(await page.$eval('[data-tracker-pairing]',e=>e===document.activeElement),true,'Pairing card receives focus without scrolling');
        await click(page,'Back');await checkTracking('pairing-back');await click(page,'Next');await checkTracking('pairing-return');
      }
    }
    // A short viewport must scroll a large facility without losing selected members.
    assets[0].specsJson = {financeStatus:'yes', financeType:'bulk_group'};
    assets[0].isFinanced = true;
    await page.setViewport({width:1366,height:640});
    await page.goto('http://localhost:3036/compact-details-validation?registerId=farm',{waitUntil:'networkidle2',timeout:120000});
    await page.waitForSelector('#asset-card-1 [data-tooltip="Manage asset"]');
    await page.$eval('#asset-card-1 [data-tooltip="Manage asset"]',e=>e.click());
    await page.waitForSelector('[data-manage-action="details"]');
    await page.$eval('[data-manage-action="details"]',e=>e.click());
    await page.$eval('[data-asset-update-section="3"]',e=>e.click());
    await page.waitForSelector('[data-asset-paperwork] [data-manage-action="finance"]', {visible: true});
    await page.click('[data-asset-paperwork] [data-manage-action="finance"]');
    const financeDialog = '[role="dialog"][aria-label="Update asset"]';
    await openSectionTile(page,'Shared facility');
    await checkPaperworkScroll(page,financeDialog);
    assert.equal(await page.$$eval('[data-facility-assets] svg', nodes => nodes.length), 0);
    assert.doesNotMatch(await page.$eval('[aria-label="Shared facility"]',el=>el.textContent),/Facility balance|Statement date/);
    await click(page,'Choose another asset');
    const groupDialog = '[aria-labelledby="bulk-finance-assets-title"]';
    await page.waitForSelector(groupDialog+' [data-asset-choice-row]');
    assert.equal(await page.$(groupDialog+' nav'),null);
    await checkPaperworkScroll(page,groupDialog);
    const choices = await page.$$eval(groupDialog+' [data-asset-choice-copy] strong',nodes=>nodes.map(n=>n.textContent));
    assert.equal(new Set(choices).size,assets.length);
    assert.equal(await page.$eval(groupDialog+' input[type=checkbox]:disabled', input => input.checked),true);
    await page.type(groupDialog+' [data-asset-choice-toolbar] input','SKB 25');
    await page.click(groupDialog+' [data-asset-choice-row]');
    await click(page,'Clear');
    assert.equal(await page.$$eval(groupDialog+' [data-asset-choice-selected="true"]', rows => rows.length),2);
    await click(page,'Cancel');
    assert.equal(await page.$$eval('[data-facility-assets] li', nodes => nodes.length),1);
    assert.equal(await page.$eval('[data-facility-assets] strong',el=>el.textContent),'1 asset selected');
    await click(page,'Choose another asset');
    assert.doesNotMatch(await page.$eval(groupDialog,el=>el.textContent),/Select all shown/i);
    for (const row of await page.$$(groupDialog+' [data-asset-choice-row]:has(input:enabled)')) await row.click();
    await click(page,'Done');
    assert.deepEqual(await page.$$eval('[data-facility-assets] li', nodes => nodes.map(n => n.textContent)),[assets[0].title,'+24 more']);
    await click(page,'Edit selection');
    assert.equal(await page.$$eval(groupDialog+' [data-asset-choice-selected="true"]', rows => rows.length),25);
    await click(page,'Clear selection');
    await page.keyboard.press('Escape');
    await page.waitForSelector(groupDialog,{hidden:true});
    assert.match(await page.$eval('[data-finance-slide]',e=>e.textContent),/25 assets selected/);
    await returnToOverview(page);
    await checkPaperworkScroll(page,financeDialog);
    await openSectionTile(page,'Shared facility');
    assert.equal(await page.$eval('[data-facility-assets] strong',e=>e.textContent),'25 assets selected');
    assert.doesNotMatch(await page.$eval(financeDialog,el=>el.textContent),/Applies to all 25 selected assets|Assets on this agreement/i);
    assert.equal(mutations.filter(method => method === 'PUT /api/asset-register').length, 2, 'Only the explicit value save and retry update the asset');
    assert.deepEqual(mutations.filter(method => method !== 'PUT /api/asset-register'),[...Array(4).fill('POST /api/asset-register/1/tracking'),'PATCH /api/asset-register/status'],'Only tracking pairing and the explicit facility save mutate other data');
    assert.equal(facilityFixture.members.length,25);
    assets[0].kind = 'tractor';
    assets[0].specsJson = {financeStatus:'yes', financeType:'asset_specific',financeCurrentOutstandingExVat:12345.67,financeBoughtForExVat:120000,
      licenseStatus:'yes',licenseRenewalDate:'2001-11-30'};
    await page.setViewport({width:1920,height:1080});
    async function openPaperwork(section) {
      await page.goto('http://localhost:3036/compact-details-validation?registerId=farm',{waitUntil:'networkidle2',timeout:120000});
      for (const selector of ['#asset-card-1 [data-tooltip="Manage asset"]','[data-manage-action="details"]',
        '[data-asset-update-section="3"]']) {
        await page.waitForSelector(selector,{visible:true});
        await page.$eval(selector,button=>button.click());
      }
      if (!section) return;
      const card='[data-asset-paperwork] [data-manage-action="'+section+'"]';
      await page.waitForSelector(card,{visible:true});
      await page.$eval(card,button=>button.click());
      const kind = section==='license' ? 'licence' : section;
      const board = '[data-'+kind+'-overview]';
      await page.waitForSelector(board,{visible:true});
      await page.waitForSelector('[data-paperwork-header] [aria-live="polite"]',{visible:true});
      const header = await page.$eval('[data-paperwork-header]',el=>({
        title:el.querySelector('h4').textContent, identity:el.parentElement.textContent,
        next:el.querySelector('button')?.textContent,
      }));
      assert.equal(header.title,kind[0].toUpperCase()+kind.slice(1)+' paperwork');
      assert.ok(await page.$eval('[data-paperwork-header]',host=>host.previousElementSibling.getBoundingClientRect().height>0),'Overview shows the asset name');
      assert.doesNotMatch(header.identity,/Usage:|Condition:|Year model:/i);
      assert.equal(await page.$(board+' [aria-live]'),null);
      assert.ok(await page.$$eval('[data-asset-paperwork] [data-guidance]',els=>els.length<=1));
      assert.equal(header.next?.replace(/^Needs review · /,''),await page.$eval(board,el=>el.querySelector('button[data-next] small')?.textContent));

    }
    const assertPulse = require('./assert-paperwork-pulse.cjs');
    const initialPolicy = insuranceAnswers;
    insuranceAnswers = {...initialPolicy,listing:'Individually',scheduledAmount:'700000',vatBasis:'Including VAT'};
    await openPaperwork();
    const hub = '[data-asset-paperwork] [data-manage-action]';
    await page.waitForFunction(selector=>document.querySelectorAll(selector+' b[aria-label$="% complete"]').length===4,{},hub);
    assert.doesNotMatch(await page.$$eval(hub,cards=>cards.map(card=>card.innerText).join(' ')),/·\s*(Review|Incomplete)/i);
    assert.equal(await page.$$eval(hub+'[data-guidance]',cards=>cards.length),1);
    for (const [section,status] of Object.entries({finance:'Financed',insurance:'Insured',license:'Licensed'})) {
      assert.equal(await page.$eval(hub+'[data-manage-action="'+section+'"] small',el=>el.textContent.trim()),status);
    }

    const beforeHubExit = mutations.length;
    await page.click('[role=dialog][aria-label="Update asset"] [aria-label="Close asset form"]');
    await page.waitForSelector('[aria-labelledby="asset-manage-title"]',{visible:true});
    assert.equal(mutations.length,beforeHubExit,'Exiting the paperwork hub is read-only');

    await openPaperwork('insurance');
    for (const [height, rows] of [[645, 2], [770, 3], [900, 4]]) {
      await checkRows(page, '[data-insurance-overview] > :last-child', 1920, height, rows);
    }
    await page.setViewport({width:1920,height:1080});
    insuranceAnswers = initialPolicy;
    async function checkPaperworkDatePicker(scope) {
      const field=scope+' [data-paperwork-date]';
      const calendar='dialog[data-paperwork-date][open]';
      const original=page.viewport();
      for (const viewport of [{width:1920,height:1080},{width:390,height:844}]) {
        await page.setViewport(viewport);
        await page.waitForSelector(field+' > input[type=text]',{visible:true});
        const height=await page.$eval(field+' > input[type=text]',el=>parseFloat(getComputedStyle(el).height)/parseFloat(getComputedStyle(document.documentElement).fontSize));
        assert.ok(height>=3.74,scope+' date field height in rem: '+height);
        await page.click(field+' button[aria-label="Open calendar"]');
        await page.waitForSelector(calendar,{visible:true});
        assert.ok(await page.$eval(calendar,dialog=>{
          const title = document.getElementById(dialog.getAttribute('aria-labelledby'))?.textContent.trim();
          return !!title && dialog.querySelector('header').textContent.trim()===title;
        }),scope+' calendar header contains only its field title');
        assert.ok(await page.$eval(calendar,el=>{
          const box=el.getBoundingClientRect();
          return box.left>=-1 && box.right<=innerWidth+1 && el.scrollWidth<=el.clientWidth+1;
        }),scope+' calendar fits at '+viewport.width+'px');
        await page.click(calendar+' [aria-label="Close calendar"]');
        await page.waitForSelector(calendar,{hidden:true});
      }
      await page.setViewport(original);
    }
    async function financeInput(label) {
      const field=await page.waitForFunction(text=>Array.from(document.querySelectorAll('[data-finance-slide] label'))
        .find(node=>node.textContent.trim().startsWith(text) && node.control?.matches('input'))?.control,{},label);
      return field.asElement();
    }
    await openPaperwork('accounting');
    const accountingFields = '[data-asset-paperwork] fieldset';
    const expectAccountingStep = title=>page.waitForSelector(accountingFields+'[aria-label="'+title+'"]');
    const openAccounting = topic=>openSectionTile(page,topic,'accounting');
    const accountingOverview = ()=>returnToOverview(page,'accounting');
    const accountingTiles = ()=>page.$$eval('[data-accounting-section]',buttons=>buttons.map(el=>el.dataset.accountingSection));
    await openAccounting('Value in your accounts');
    await expectAccountingStep('Value in your accounts');
    const accountValueHelp = 'Choose a reporting date to estimate the figures';
    assert.ok((await page.$eval('[data-paperwork-header]',el=>el.textContent)).includes(accountValueHelp));
    const carryingSwitch='[role=switch][aria-label="Net book value VAT"]';
    await page.focus(carryingSwitch);
    await page.keyboard.press('ArrowDown');
    const vatChoices='[role=group][aria-label="Net book value VAT basis"]';
    await page.waitForSelector(vatChoices);
    assert.deepEqual(await page.$$eval(vatChoices+' button',buttons=>buttons.map(button=>button.title)),
      ['Choose VAT','Excluding VAT','Including VAT','No VAT','Unknown']);
    await page.click(vatChoices+' button[title="No VAT"]');
    await page.type(accountingFields+' input[inputmode=decimal]','0');
    await accountingOverview();
    assert.equal(await page.$eval('[data-accounting-section="Value in your accounts"]',el=>el.dataset.state),'partial');
    await openAccounting('Acquisition details');
    await expectAccountingStep('Acquisition details');
    await assertPulse(page,'owner-accounting');
    await checkPaperworkDatePicker(accountingFields);
    assert.ok(await page.$eval(accountingFields,el=>{
      const date=el.querySelector('[data-paperwork-date] input');
      const cost=el.querySelector('input[inputmode=decimal]').closest('[class*=loanRow]');
      return Math.abs(date.getBoundingClientRect().height-cost.getBoundingClientRect().height)<=1;
    }),'Acquisition date and cost controls have equal heights');
    assert.equal(accountingAnswers.carrying,'0');
    assert.equal(accountingAnswers.carryingVat,'No VAT');
    assert.equal(await page.$$eval(accountingFields+' > :not(template)',els=>els.length),4);
    await click(page,'Attach a purchase document');
    await expectAccountingStep('Documents');
    await page.click('[data-paperwork-save]');
    await page.waitForSelector('[data-accounting-overview]');
    await openAccounting('Depreciation terms');
    await expectAccountingStep('Straight-line details');
    const usefulLife = accountingFields+' input[placeholder="e.g. 8"]';
    await fillValue(usefulLife,'0');
    await page.click('[data-paperwork-save]');
    await page.waitForFunction(()=>document.querySelector('[role="alert"]')?.textContent.includes('useful life greater than zero'));
    assert.ok(!accountingAnswers.life);
    await fillValue(usefulLife,'8');
    await page.type(accountingFields+' input[placeholder="Enter amount"]','0');
    await accountingOverview();
    assert.match(await page.$eval('[data-accounting-section="Depreciation terms"]',el=>el.textContent),/Useful life · 8 years/);
    await openAccounting('Depreciation terms');
    assert.equal(await page.$eval(accountingFields+' input[placeholder="Enter amount"]',el=>el.value),'0');
    await accountingOverview();
    await openAccounting('Depreciation setup');
    await expectAccountingStep('Depreciation setup');
    const startDate = accountingFields+' input[aria-label="Depreciation start date"]';
    assert.equal(await page.$eval(startDate,input=>input.value),'');
    await fillValue(startDate,'30/11/2026');
    await page.click('[data-paperwork-save]');
    await page.waitForFunction(()=>document.querySelector('[role="alert"]')?.textContent.includes('before the asset is available'));
    assert.ok(!accountingAnswers.start);
    await click(page,'Use ready-for-use date');
    assert.equal(await page.$eval(startDate,input=>input.value),'01/12/2026');
    await page.click('button[aria-label^="Depreciation method"]');
    const methods = '[role=group][aria-label="Depreciation method"] button';
    await page.waitForSelector(methods);
    assert.ok(await page.$$eval(methods,nodes=>nodes.length===5 && nodes.every(node=>{
      const caption = node.querySelector('small');
      return caption?.textContent && caption.scrollWidth <= caption.clientWidth + 1;
    })));
    await click(page,'Units of production'); await click(page,'Save method');
    await page.waitForSelector('[data-accounting-overview]');
    await openAccounting('Depreciation terms');
    await expectAccountingStep('Units of production details');
    const terms = await page.$eval(accountingFields+'[aria-label="Units of production details"]',el=>el.textContent);
    assert.match(terms,/Expected lifetime units/i);
    assert.match(terms,/Unit of measure/i);
    assert.doesNotMatch(terms,/Useful life in years/i);
    await accountingOverview();
    assert.equal(accountingAnswers.start,accountingAnswers.available);
    await openAccounting('Notes');
    await page.type(accountingFields+' textarea','Reviewed');
    rejectAccountingSave=true;
    await page.click('[data-paperwork-save]');
    await page.waitForFunction(()=>document.querySelector('[data-asset-paperwork] [role=alert]')?.textContent.includes('Unable to save'));
    assert.equal(await page.$('[data-accounting-overview]'),null);
    assert.equal(await page.$eval(accountingFields+' textarea',el=>el.value),'Reviewed');
    await page.click('[data-paperwork-save]');
    await page.waitForSelector('[data-accounting-overview]');
    assert.match(await page.$eval('[data-accounting-section="Notes"]',el=>el.textContent),/Reviewed/);
    assert.equal(accountingAnswers.note,'Reviewed');
    await openAccounting('Notes');
    await page.focus(accountingFields+' textarea');
    await page.keyboard.press('End');
    await page.keyboard.type(' with accountant');
    await accountingOverview();
    assert.equal(accountingAnswers.note,'Reviewed with accountant');
    await openAccounting('Documents'); await expectAccountingStep('Documents');
    assert.equal(await page.$(accountingFields+' textarea'),null);
    await accountingOverview();
    await openPaperwork('accounting');
    await openAccounting('Notes');
    assert.equal(await page.$eval(accountingFields+' textarea',el=>el.value),'Reviewed with accountant');
    await accountingOverview();
    await openAccounting('Value in your accounts');
    assert.equal(await page.$eval(accountingFields+' input[inputmode=decimal]',el=>el.value),'0');

    accountingAnswers={treatment:'Fixed asset',depreciates:'Yes',method:'Straight-line',start:'2024-01-01',
      life:'5',residual:'10000',residualVat:'No VAT',acquisitionCost:'110000',vatBasis:'No VAT'};
    await openPaperwork('accounting');
    await openAccounting('Value in your accounts');
    const bookDateInput=accountingFields+' input[aria-label="Reporting date"]';
    async function fillValue(selector,text) {
      await page.$eval(selector,el=>{el.focus();el.select();});
      await page.keyboard.type(text);
    }
    const amounts=accountingFields+' input[inputmode="decimal"]';
    async function chooseBookDate(day,carrying) {
      await fillValue(bookDateInput,day);
      await page.waitForFunction((selector,value)=>document.querySelector(selector)?.value===value &&
        !document.querySelector('[data-paperwork-save]').disabled,{},amounts,carrying);
    }
    await chooseBookDate('31/12/2024','90 000.00');
    assert.match(await page.$eval('[data-book-estimate]',el=>el.innerText),/Accumulated depreciation R 20/);
    assert.equal(bookHistory.size,0);
    await fillValue(amounts,'89800');
    const keepEstimate='[data-book-estimate] input[type=checkbox]';
    await page.waitForSelector(keepEstimate);
    await page.waitForSelector('[data-paperwork-save]:disabled');
    await page.click(keepEstimate);
    await page.waitForSelector('[data-paperwork-save]:enabled');
    assert.equal(await page.$eval(amounts,el=>el.value),'89 800','Confirmation preserves the manual figure');
    await fillValue(amounts,'89700');
    await page.waitForSelector('[data-paperwork-save]:disabled');
    assert.equal(await page.$eval(keepEstimate,el=>el.checked),false,'An edit invalidates the previous confirmation');
    await fillValue(amounts,'89800');
    const depreciationInput=await page.$$(amounts);
    await depreciationInput[1].evaluate(el=>{el.focus();el.select();});
    await page.keyboard.type('20200');
    await chooseBookDate('31/12/2025','70 000.00');
    await chooseBookDate('31/12/2024','89 800');
    assert.equal(await depreciationInput[1].evaluate(el=>el.value),'20 200','Return to both manual figures without saving another date');
    await accountingOverview();
    assert.equal(bookHistory.get('2024-12-31').carrying,'89800');
    await openAccounting('Value in your accounts');
    await chooseBookDate('31/12/2025','70 000.00');
    assert.equal(bookHistory.size,1);
    await accountingOverview();
    await openAccounting('Value in your accounts');
    await chooseBookDate('31/12/2024','89 800');
    assert.match(await page.$eval('[data-book-estimate]',el=>el.innerText),/recorded figures/);
    assert.equal(bookHistory.get('2025-12-31').carrying,'70000.00');
    assert.equal(bookHistory.get('2024-12-31').accumulated,'20200');
    console.log('PASS editable straight-line estimates, explicit confirmation and earlier recorded values');

    const tractorBooks={treatment:'Fixed asset',depreciates:'Yes',method:'Straight-line',start:'2025-01-01',
      life:'5',residual:'100000',residualVat:'Excluding VAT',acquisitionCost:'750000',vatBasis:'Excluding VAT'};
    const readAmounts=()=>page.$$eval(amounts,inputs=>inputs.map(input=>input.value));
    async function openBookFixture(figures) {
      accountingAnswers={...tractorBooks,...figures};
      await openPaperwork('accounting');
      await openAccounting('Value in your accounts');
      await page.waitForSelector('[data-book-estimate]');
    }
    // A saved VAT choice on its own is an incomplete draft, even on a previously selected date.
    await openBookFixture({bookDate:'2026-12-01',bookDraft:'Yes',carrying:'',accumulated:'',accumulatedVat:'Excluding VAT'});
    assert.deepEqual(await readAmounts(),['500 684.93','249 315.07']);
    assert.deepEqual(await page.$$eval(accountingFields+' [role=switch][aria-label$=" VAT"]',els=>els.map(el=>el.textContent)),['Excl. VAT','Excl. VAT']);
    assert.equal(accountingAnswers.carrying,'');
    assert.equal(accountingAnswers.accumulated,'');
    await page.$eval(amounts,el=>{el.focus();el.select();});
    await page.keyboard.press('Backspace');
    await page.waitForFunction(()=>document.querySelector('[data-paperwork-save]').disabled);
    await fillValue(amounts,'500684.93');
    await accountingOverview();
    assert.equal(accountingAnswers.carrying,'500684.93');
    assert.equal(accountingAnswers.accumulated,'249315.07');
    assert.equal(accountingAnswers.carryingVat,'Excluding VAT');
    await openBookFixture({accumulated:'0',accumulatedVat:'No VAT',carryingVat:'Including VAT'});
    await fillValue(bookDateInput,'31/12/2026');
    await page.waitForSelector(keepEstimate);
    await page.waitForSelector('[data-paperwork-save]:disabled');
    await page.click(keepEstimate);
    await page.waitForSelector('[data-paperwork-save]:enabled');
    assert.deepEqual(await readAmounts(),['490 000.00','0']);
    assert.deepEqual(await page.$$eval(accountingFields+' [role=switch][aria-label$=" VAT"]',els=>els.map(el=>el.textContent)),['Excl. VAT','No VAT']);
    await openBookFixture({bookDate:'2026-12-01',carrying:'0',carryingVat:'No VAT',bookDraft:'No',accumulated:''});
    assert.deepEqual(await readAmounts(),['0','']);
    assert.match(await page.$eval('[data-book-estimate]',el=>el.textContent),/recorded figures/);
    console.log('PASS VAT-only drafts prefill both editable book figures and preserve manual zeroes and confirmed records');

    await click(page,'Agree');
    assert.deepEqual(await readAmounts(),['500 684.93','249 315.07']);
    assert.deepEqual(await page.$$eval(accountingFields+' [role=switch][aria-label$=" VAT"]',els=>els.map(el=>el.textContent)),['Excl. VAT','Excl. VAT']);
    assert.equal(accountingAnswers.carrying,'0','Agree only updates the form until confirmed');
    assert.equal(await page.$eval('[data-book-estimate] button',el=>el.textContent),'Agreed');
    await fillValue(amounts,'510000');
    assert.equal(await page.$eval('[data-book-estimate] button',el=>el.disabled),false);
    await page.waitForSelector('[data-paperwork-save]:disabled');
    await click(page,'Use both estimates');
    await accountingOverview();
    assert.equal(accountingAnswers.carrying,'500684.93');
    assert.equal(accountingAnswers.accumulated,'249315.07');
    await openAccounting('Value in your accounts');
    assert.deepEqual(await readAmounts(),['500 684.93','249 315.07']);
    console.log('PASS agreeing applies both figures and VAT bases, permits further edits, and saves on confirmation');

    accountingAnswers={};
    await openPaperwork('accounting');
    assert.deepEqual(await accountingTiles(),['Accounting treatment']);
    async function treatment(label) {
      await openAccounting('Accounting treatment');
      const options='[role=group][aria-label="How is this recorded in your books?"]';
      await page.waitForSelector(options);
      assert.ok(await page.$$eval(options+' button',els=>els.every(el=>el.querySelector('small')?.textContent.trim())));
      await page.click(options+' button[title="'+label+'"]');
      await click(page,'Save choice');
      await page.waitForSelector(options,{hidden:true});
      await returnToOverview(page,'accounting');
    }
    await treatment('Ask my accountant');
    assert.equal(await page.$eval('[data-accounting-section="Accounting treatment"]',el=>el.dataset.state),'deferred');
    await openAccounting('Accounting treatment');
    const treatmentOptions='[role=group][aria-label="How is this recorded in your books?"]';
    await page.click(treatmentOptions+' button[title="Other"]');
    await click(page,'Enter manually');
    const customTreatment='input[maxlength="80"]';
    await page.waitForSelector(customTreatment,{visible:true});
    await page.type(customTreatment,'Custom classification');
    await click(page,'Save treatment');
    await page.waitForSelector(customTreatment,{hidden:true});
    assert.match(await page.$eval('[data-accounting-section="Accounting treatment"]',el=>el.textContent),/Custom classification/);
    await treatment('Inventory');
    assert.ok((await accountingTiles()).includes('Value in your accounts'));
    assert.ok(!(await accountingTiles()).includes('Depreciation setup'));
    await treatment('Expensed');
    assert.ok(!(await accountingTiles()).includes('Value in your accounts'));
    await treatment('Fixed asset');
    assert.equal(await page.$eval('[data-accounting-section="Accounting treatment"]',el=>el.dataset.state),'complete');
    assert.ok(!(await accountingTiles()).includes('Depreciation terms'));
    await openAccounting('Depreciation setup');
    const chooseAccountingAnswer=async (label,answer)=>{
      await page.click('button[aria-label^="'+label+' —"]');
      const group='[role=group][aria-label="'+label+'"]';
      assert.ok(await page.$eval(group,el=>el.closest('[role=dialog]').querySelector('header p').textContent.trim()));
      await page.click(group+' button[title="'+answer+'"]');
      await click(page,'Save choice');
    };
    await chooseAccountingAnswer('Depreciation status','Fully depreciated');
    await page.waitForSelector('[data-accounting-overview]');
    await openAccounting('Asset status');
    await chooseAccountingAnswer('Still in use?','Yes');
    await accountingOverview();
    assert.equal(accountingAnswers.fullyDepreciated,'Yes');
    assert.equal(accountingAnswers.inUse,'Yes');
    await openAccounting('Depreciation setup');
    await chooseAccountingAnswer('Depreciation status','Being depreciated');
    await expectAccountingStep('Depreciation setup');
    await accountingOverview();
    await openAccounting('Asset status');
    await chooseAccountingAnswer('Disposal status','Disposed');
    await page.waitForFunction(()=>document.querySelector('[data-paperwork-header]')?.textContent.includes('still uses this asset after disposal'));
    await accountingOverview();
    assert.equal(accountingAnswers.inUse,'');
    assert.equal(await page.$eval('[data-accounting-section="Asset status"]',el=>el.dataset.state),'partial');
    await openAccounting('Asset status');
    await chooseAccountingAnswer('Still in use?','No');
    await page.waitForSelector('[data-accounting-overview]');
    assert.equal(accountingAnswers.inUse,'No');
    assert.equal(await page.$eval('[data-accounting-section="Asset status"]',el=>el.dataset.state),'complete');
    assert.ok((await accountingTiles()).includes('Depreciation setup'));
    assert.ok((await accountingTiles()).includes('Disposal details'));
    await openAccounting('Disposal details');
    await expectAccountingStep('Disposal details');
    console.log('PASS accounting treatment, status-dependent sections, separate notes/documents, date shortcut, zero amounts and VAT choices');
    licenceAnswers.licenseRenewalDate=assets[0].specsJson.licenseRenewalDate;
    await openPaperwork('license');
    assert.match(await page.$eval('[data-asset-paperwork]',section=>section.textContent),/Disc expired/);
    const licenceTileNames=()=>page.$$eval('[data-licence-section]',els=>els.map(el=>el.dataset.licenceSection));
    assert.equal(await page.$eval('[data-licence-section="Licence details"]',el=>el.dataset.guidance),'review');
    await openSectionTile(page,'Licence details','licence');
    const highlighted='fieldset input[data-guidance="review"]';
    await page.waitForSelector(highlighted,{visible:true});
    await assertPulse(page,'owner-licence');
    assert.equal(await page.$$eval('[data-asset-paperwork] [data-guidance]',els=>els.length),1);
    await page.focus(highlighted);
    assert.equal(await page.$(highlighted),null);
    await returnToOverview(page,'licence');
    licenceAnswers={licenseStatus:'Unknown'};
    await openPaperwork('license');
    assert.deepEqual(await licenceTileNames(),['Licence status']);
    async function chooseLicence(label) {
      await openSectionTile(page,'Licence status','licence');
      const options='[role=group][aria-label="Licence status"] button';
      await page.waitForSelector(options+'[title="'+label+'"]');
      await page.click(options+'[title="'+label+'"]');
      await click(page,'Save status');
      await page.waitForSelector(options,{hidden:true});
      await returnToOverview(page,'licence');
    }
    await chooseLicence('Unknown');
    await openPaperwork('license');
    assert.deepEqual(await licenceTileNames(),['Licence status','Notes','Documents']);
    await openSectionTile(page,'Notes','licence');
    await page.type('fieldset[aria-label="Notes"] textarea','Awaiting owner confirmation');
    await returnToOverview(page,'licence');
    await chooseLicence('Unlicensed');
    assert.deepEqual(await licenceTileNames(),['Licence status','Notes','Documents']);
    assert.equal(await page.$('[data-licence-section][data-guidance]'),null);
    await openPaperwork('license');
    assert.deepEqual(await licenceTileNames(),['Licence status','Notes','Documents']);
    assert.equal(await page.$('[data-licence-section][data-guidance]'),null);
    assert.equal(await page.$eval('[data-licence-section="Notes"] small',el=>el.textContent),'Awaiting owner confirmation');
    await chooseLicence('Deregistered');
    Object.assign(licenceAnswers,{engineNumber:'',registeredOwner:''});
    await openPaperwork('license');
    await openSectionTile(page,'Licence details','licence');
    const licenceForm='fieldset[aria-label="Licence details"]';
    assert.equal(await page.$(licenceForm+' [data-paperwork-date]'),null);
    async function nextInput(key) {
      const selector=licenceForm+' [data-question="'+key+'"] + * input[data-guidance="pending"]';
      await page.waitForSelector(selector,{visible:true,timeout:4000});
      assert.equal(await page.$$eval('[data-asset-paperwork] [data-guidance]',nodes=>nodes.length),1);
      return selector;
    }
    for (const [key,value] of [['licenseRegistrationNumber','CAW 123'],['engineNumber','EN1'],['registeredOwner','Farm']]) {
      await nextInput(key);
      await page.type(licenceForm+' [data-question="'+key+'"] + * input',value);
    }
    assert.equal(await page.$eval(await nextInput('titleholder'),el=>el.getAttribute('aria-label')),'Titleholder');
    await page.click(licenceForm+' [data-licence-identity="titleholder"] label');
    await nextInput('type');
    // Let the previous input transition from its focus colour to its resting colour.
    await page.waitForFunction(selector=>{
      const form=document.querySelector(selector);
      const owner=form.querySelector('[data-licence-identity="registeredOwner"] input');
      const holder=form.querySelector('input[aria-label="Titleholder"]');
      const style=el=>[getComputedStyle(el).fontWeight,getComputedStyle(el).color,getComputedStyle(el).backgroundColor,getComputedStyle(el).opacity].join('|');
      return holder.readOnly && holder.value===owner.value && style(holder)===style(owner);
    },{timeout:4000},licenceForm);

    await page.type(licenceForm+' [data-question="type"] + * input','Code 10');
    assert.equal(await page.$(licenceForm+' [data-guidance]'),null);
    await returnToOverview(page,'licence');
    assert.equal(licenceAnswers.titleholderSameAsOwner,'Yes');
    licenceAnswers.licenseStatus='Deregistration pending';
    await openPaperwork('license');
    await openSectionTile(page,'Licence status','licence');
    const licenceChoices='[role=group][aria-label="Licence status"] button';
    await page.waitForSelector(licenceChoices);
    assert.deepEqual(await page.$$eval(licenceChoices,buttons=>buttons.map(button=>button.title)),
      ['Licensed','Expired','Unlicensed','Deregistered','Unknown','Not applicable']);
    assert.equal(await page.$(licenceChoices+'[aria-pressed="true"]'),null);
    const previousVersion=licenceVersion;
    await click(page,'Back');
    assert.equal(licenceVersion,previousVersion);
    assert.equal(licenceAnswers.licenseStatus,'Deregistration pending');
    assert.deepEqual(await licenceTileNames(),['Licence status','Notes','Documents']);
    await chooseLicence('Deregistered');
    assert.deepEqual(await licenceTileNames(),['Licence status','Deregistration details','Licence details','Notes','Documents']);
    assert.equal(await page.$eval('[data-licence-section][data-guidance]',el=>el.dataset.licenceSection),'Deregistration details');
    await openSectionTile(page,'Deregistration details','licence');
    assert.doesNotMatch(await page.$eval('fieldset',el=>el.innerText),/submitted|reference/i);
    assert.match(await page.$eval('fieldset',el=>el.innerText),/Confirmed deregistration date/i);
    await returnToOverview(page,'licence');
    await chooseLicence('Expired');
    await openSectionTile(page,'Licence details','licence');
    assert.match(await page.$eval('fieldset',el=>el.innerText),/Licence disc expiry date/i);
    await checkPaperworkDatePicker('fieldset[aria-label="Licence details"]');
    await returnToOverview(page,'licence');
    await chooseLicence('Not applicable');
    assert.deepEqual(await licenceTileNames(),['Licence status','Notes','Documents']);
    assert.equal(await page.$eval('[data-licence-section="Notes"] small',el=>el.textContent),'Awaiting owner confirmation');
    console.log('PASS licence status, disc expiry, legacy status, deregistration, notes, documents and reopen');
    await openPaperwork('finance');
    await openSectionTile(page,'Agreement details');
    const agreementForm=()=>page.$eval('[data-finance-slide]',el=>el.textContent);
    async function expectTaskTitle(title) {
      await page.waitForFunction(title=>{
        const host=document.querySelector('[data-paperwork-header]');
        return host?.querySelector('h3')?.textContent===title && host.querySelector('h3').getBoundingClientRect().height>0 &&
          !host.previousElementSibling.getBoundingClientRect().height && !host.querySelector('h4').getBoundingClientRect().height;
      },{},title);
    }
    await expectTaskTitle('What are the agreement details?');
    await assertPulse(page,'owner-finance');
    await page.$eval('[data-guidance]',field=>field.focus());
    assert.equal(await page.$('[data-guidance]'),null);
    await page.evaluate(()=>document.activeElement.blur());
    await assertPulse(page,'owner-finance-after-blur');
    assert.doesNotMatch(await agreementForm(),/Schedule options|First scheduled payment|Revolving facility or overdraft|Balloon due date/i);
    assert.ok(await page.$eval('[data-finance-slide] [class*="agreementPayments"]',fields=>{
      const cards=Array.from(fields.children);
      const original=fields.parentElement.querySelector(':scope > [class*="field"]:not(legend)');
      const box=original.getBoundingClientRect();
      const [frequency,instalment]=cards.map(card=>card.getBoundingClientRect());
      return cards.length===2 && Math.abs(frequency.height-instalment.height)<2 && cards.every(card=>{
        const style=getComputedStyle(card);
        return parseFloat(style.borderTopWidth)>0 && parseFloat(style.borderRadius)>0 &&
          Math.abs(card.getBoundingClientRect().width-box.width)<2;
      }) && Math.abs(cards[0].getBoundingClientRect().left-box.left)<2 &&
        cards[1].getBoundingClientRect().left>cards[0].getBoundingClientRect().right+4;
    }),'Payment fields should align with the original boxed fields');
    async function checkFinanceAmountInset() {
      assert.ok(await page.$eval('[data-finance-slide] [class*="loanAmount"] input',input=>{
        const prefix=input.previousElementSibling.getBoundingClientRect();
        const box=input.getBoundingClientRect();
        return box.left>prefix.right && parseFloat(getComputedStyle(input).paddingLeft)>=2 &&
          input.scrollLeft===0;
      }),'The amount should start inside its input with room after the rand prefix');
    }
    await checkFinanceAmountInset();
    console.log('PASS boxed agreement payments without schedule options');
    assert.doesNotMatch(await agreementForm(),/Original loan amount|Interest rate|Agreement start date/i);
    assert.doesNotMatch(await agreementForm(),/Outstanding balance|Balance as at|Settlement quote/);
    // Editing the agreement cannot overwrite a statement posted after the form opened.
    assets[0].specsJson.financeCurrentOutstandingExVat=12654.32;
    financeAnswers.balanceDate='2099-12-12';
    const response=()=>page.waitForResponse(r=>r.url().endsWith('/api/asset-register/status') && r.request().method()==='PATCH');
    await (await financeInput('Financier')).type('Example bank');
    await Promise.all([response(),page.click('[data-paperwork-save]')]);
    await openSectionTile(page,'Agreement terms');
    assert.doesNotMatch(await agreementForm(),/What does this agreement cover|Financier|Agreement reference/i);
    await expectTaskTitle('What are the repayment terms?');
    const estimates=await page.waitForSelector('[data-finance-slide] aside[aria-label="Estimates"]',{visible:true});
    await require('./assert-repayment-layout.cjs')(page);
    assert.deepEqual(await estimates.$$eval('section h4',heads=>heads.map(el=>el.textContent)),
      ['Annual instalment','Estimated balance']);
    assert.doesNotMatch(await estimates.evaluate(el=>el.textContent),/First (?:monthly |annual )?payment/i);
    const statementLink='button[data-statement-editor]';
    const confirmationSwitch='[role="switch"][aria-label="Correct outstanding balance"]';
    const statementDialog='[role="dialog"]:has([aria-label="Close statement balance"])';
    const statementAmount=()=>page.waitForSelector(statementDialog+' input[inputmode="decimal"]',{visible:true});
    assert.equal(await page.$(statementDialog),null);
    assert.equal(await page.$eval(statementLink,el=>el.textContent),'Edit statement balance');
    assert.match(await estimates.evaluate(el=>el.textContent),/saved statement is dated in the future/);
    assert.ok(await page.$eval(confirmationSwitch,el=>el.disabled),'A missing estimate cannot be confirmed');
    assert.doesNotMatch(await estimates.evaluate(el=>el.textContent),/Estimates|Lender statement|Edit statement balance/i);
    assert.ok(await page.$eval(statementLink,button=>button.nextElementSibling?.hasAttribute('data-paperwork-save')),
      'Statement action should be immediately before Save in the repayment terms footer');
    const termsViewport=page.viewport();
    await page.setViewport({width:1920,height:870});
    assert.ok(await page.$eval(financeDialog,dialog=>{
      const body=dialog.querySelector('[class*="pagedBody"]');
      const save=dialog.querySelector('[data-paperwork-save]');
      return body.scrollHeight<=body.clientHeight+2 && save.getBoundingClientRect().bottom<=innerHeight;
    }),'Opening repayment terms should fit above Save on desktop');
    assert.ok(await estimates.$eval('section + section',balance=>
      parseFloat(getComputedStyle(balance).paddingTop)>16 && parseFloat(getComputedStyle(balance).marginTop)>16),
      'Separate the instalment and outstanding balance on each side of the divider');
    await page.screenshot({path:path.join(output,'finance-terms-footer.png')});
    await page.setViewport(termsViewport);
    const term=await financeInput('Finance term (months)');
    const agreementStartInput=await financeInput('Agreement start date');
    const agreementEndInput=await financeInput('Agreement end date');
    await term.type('1');
    await agreementStartInput.type('31/01/2024');
    await page.waitForFunction(input=>input.value==='29/02/2024',{},agreementEndInput);
    await term.click({clickCount:3});
    await term.type('2');
    await page.waitForFunction(input=>input.value==='31/03/2024',{},agreementEndInput);
    // After testing month-end rollover, include the 2026 statement and first repayment in the agreement.
    await term.click({clickCount:3});
    await term.type('36');
    await page.waitForFunction(input=>input.value==='31/01/2027',{},agreementEndInput);
    await (await financeInput('Original loan amount')).type('80000');
    await checkFinanceAmountInset();
    const calendarInsets=await page.$$eval('[data-finance-slide] button[aria-label="Open calendar"]',buttons=>
      buttons.filter(button=>button.getBoundingClientRect().height).map(button=>{
        const field=button.previousElementSibling.getBoundingClientRect();
        const icon=button.getBoundingClientRect();
        return icon.top>=field.top+2 && icon.bottom<=field.bottom-2 &&
          button.querySelector('svg').getBoundingClientRect().height<field.height/2;
      }));
    assert.ok(calendarInsets.length>=3 && calendarInsets.every(Boolean),'Finance calendar buttons should fit inside the date fields');
    const balloonSwitch='[role="switch"][aria-label="Balloon payment"]';
    assert.equal(await page.$eval(balloonSwitch,el=>el.getAttribute('aria-checked')),'false');
    const estimateSwitch='[role="switch"][aria-label="Estimated instalment VAT"]';
    const balanceSwitch='[role="switch"][aria-label="Estimated outstanding balance VAT"]';
    await page.click(balanceSwitch);
    assert.equal(await page.$eval(balanceSwitch,el=>el.getAttribute('aria-checked')),'false');
    assert.equal(await page.$eval(estimateSwitch,el=>el.getAttribute('aria-checked')),'true');
    await page.click(balanceSwitch);
    const estimateText=()=>page.$eval('[data-finance-slide] aside',element=>element.textContent);
    assert.doesNotMatch(await estimateText(),/balloon/i);
    await page.click(balloonSwitch);
    assert.doesNotMatch(await estimateText(),/Final balloon/i);
    await page.waitForFunction(()=>{
      const input=document.querySelector('[data-finance-slide] input[min="0.01"][max="100"]');
      if (!input || document.activeElement!==input) return false;
      const rect=input.getBoundingClientRect();
      return rect.top>=0 && rect.bottom<=document.querySelector('[data-paperwork-save]').getBoundingClientRect().top;
    });
    const purchaseInput=await page.$('input[aria-label="Purchase price excl. VAT"]');
    assert.equal(await purchaseInput.evaluate(input=>input.value),'80 000');
    async function selectLoanVat(choice) {
      const selector='[role="switch"][aria-label="Original loan amount VAT"]';
      await page.click(selector);
      assert.equal(await page.$eval(selector,el=>el.getAttribute('aria-checked')),String(choice==='Including VAT'));
    }
    await selectLoanVat('Including VAT');
    const grossPrice=await page.waitForSelector('input[aria-label="Purchase price incl. VAT"]');
    assert.equal(await grossPrice.evaluate(input=>input.value),'92 000');
    await grossPrice.click({clickCount:3});
    await grossPrice.type('115000');
    await selectLoanVat('Excluding VAT');
    const netPrice=await page.waitForSelector('input[aria-label="Purchase price excl. VAT"]');
    assert.equal(await netPrice.evaluate(input=>input.value),'100 000');
    await page.type('[data-finance-slide] input[max="100"][step="0.01"]','5');
    assert.match(await estimateText(),/Final balloon.*R 5 000/);
    await Promise.all([response(),page.click('[data-paperwork-save]')]);
    assert.deepEqual(financeWrites.at(-1).financeBalloonBasis,{purchasePrice:'100000',percent:'5'});
    assert.equal(financeWrites.at(-1).financeBalloonPaymentExVat,5000);
    assert.ok(!Object.hasOwn(financeWrites.at(-1),'financeCurrentOutstandingExVat'));
    assert.equal(assets[0].specsJson.financeCurrentOutstandingExVat,12654.32);
    await page.waitForSelector('[data-finance-overview]');
    assert.equal(await page.$('[data-finance-section="Repayments"]'),null);
    async function openStatement() {
      await openSectionTile(page,'Agreement terms');
      await page.click(statementLink);
      await page.waitForSelector(statementDialog,{visible:true});
    }
    const correctionVat=statementDialog+' [role="switch"][aria-label="Balance on statement VAT"]';
    async function enterStatement(amount,date) {
      if (await page.$eval(correctionVat,el=>el.getAttribute('aria-checked')==='true')) await page.click(correctionVat);
      const field=await statementAmount();
      await field.click({clickCount:3});
      await field.type(amount);
      const day=await page.$(statementDialog+' input[aria-label="Statement date"]');
      await day.click({clickCount:3});
      await day.type(date);
      await click(page,'Save balance');
      await page.waitForSelector(statementDialog,{hidden:true});
      assert.ok(await page.$(statementLink),'Saving only the balance returns to the open agreement terms');
      await returnToOverview(page);
    }
    await openStatement();
    const editorViewport=page.viewport();
    for (const width of [1672,390]) {
      await page.setViewport({width,height:width===390 ? 844 : 941});
      // The website canvas updates its scale after the browser resizes.
      await page.waitForFunction((selector,width)=>{
        const dialog=document.querySelector(selector);
        const [amount,date]=dialog.querySelector('[class*="balanceCorrection"]').children;
        const rect=dialog.getBoundingClientRect(), a=amount.getBoundingClientRect(), d=date.getBoundingClientRect();
        const body=amount.parentElement.parentElement;
        return innerWidth===width && body.scrollWidth<=body.clientWidth+1 && d.top>=a.bottom &&
          rect.left>=-1 && rect.right<=innerWidth+1 && (width!==1672 || dialog.offsetWidth===620);
      },{},statementDialog,width);
      await page.screenshot({path:path.join(output,'finance-statement-editor-'+width+'.png')});
    }
    await page.setViewport(editorViewport);
    assert.equal(await (await statementAmount()).evaluate(input=>input.value),'14 552.47');
    await click(page,'Save balance');
    await page.waitForSelector(statementDialog+' [role="alert"]');
    await page.click(correctionVat);
    assert.equal(await (await statementAmount()).evaluate(input=>input.value),'12 654.32');
    await enterStatement('12345,67','01/01/2026');
    assert.equal(assets[0].specsJson.financeCurrentOutstandingExVat,12345.67);
    assert.equal(financeAnswers.balanceDate,'2026-01-01');
    async function reviewStatementDay(useShortcut=false) {
      await openSectionTile(page,'Agreement terms');
      const date=await page.waitForSelector('[aria-label="Estimates"] input[placeholder="DD/MM/YYYY"]');
      if (useShortcut) {
        await click(page,'View statement ·');
        await page.waitForFunction(input=>input.value==='01/01/2026',{},date);
      } else {
        await date.click({clickCount:3});
        await date.type('01/01/2026');
      }
      await page.waitForSelector(confirmationSwitch+':enabled');
    }
    await reviewStatementDay(true);
    const displayedAmount=await page.$eval('[aria-label="Outstanding balance"] output',el=>el.textContent);
    await page.click(confirmationSwitch);
    assert.equal(await page.$(statementLink),null);
    const statementSummary='section[aria-label="Balance on statement"]';
    assert.equal(await page.$eval(statementSummary+' output',el=>el.textContent),displayedAmount);
    assert.equal(await page.$eval(statementSummary+' label > span:first-child',el=>el.textContent),'Statement date');
    assert.equal(await page.$eval(statementSummary+' input',el=>el.value),'01/01/2026');
    await page.click(statementSummary+' [aria-label="Balance on statement VAT"]');
    assert.equal(await page.$eval(confirmationSwitch,el=>el.getAttribute('aria-checked')),'true');
    assert.equal(repayments.agreed,null,'Confirmation waits for Save');
    await returnToOverview(page);
    assert.deepEqual(repayments.agreed,{day:'2026-01-01',amount:'12345.67'});
    await reviewStatementDay();
    assert.equal(await page.$(statementLink),null,'The saved confirmation reopens on for the same date and amount');
    await page.click(confirmationSwitch);
    assert.ok(await page.$(statementLink));
    await returnToOverview(page);
    assert.equal(repayments.agreed,null);
    assert.equal(assets[0].specsJson.financeCurrentOutstandingExVat,12345.67);
    console.log('PASS carrying the displayed balance and date into the statement and reopening the confirmation');
    console.log('PASS independent agreement and dated statement balances, including concurrent lender updates');
    Object.assign(financeAnswers,{pledged:'Yes',securityPurpose:'An overdraft',securityAmountBasis:'No separate amount stated',
      showPaymentTerms:'Yes',showSettlementQuote:'Yes',paymentFrequency:'Seasonal',scheduledInstalment:'4500'});
    const financeSlide = '[data-finance-slide] fieldset';
    const topics = ['Agreement details','Agreement terms','Security','Notes','Documents'];
    const visitedFinance = new Set();
    for (const width of [1920,390]) {
      await page.setViewport({width,height:width===1920 ? 1080 : 844});
      await openPaperwork('finance');
      await checkPaperworkScroll(page,financeDialog);
      if (width===1920) {
        assert.deepEqual(await page.$$eval('[data-finance-section]',els=>els.map(el=>el.dataset.financeSection)),['Finance status',...topics]);
        assert.equal(await page.$eval('[data-finance-section="Security"]',el=>el.dataset.state),'complete');
        assert.match(await page.$eval('[data-finance-section="Agreement details"]',el=>el.textContent),/Example bank/);
      }
      for (const topic of topics) {
        await openSectionTile(page,topic);
        await page.waitForSelector(financeSlide);
        await checkPaperworkScroll(page,financeDialog);
        if (topic==='Agreement details') assert.doesNotMatch(await agreementForm(),/Outstanding balance|Balance as at|Settlement quote/i);
        for (const trigger of await page.$$(financeSlide+' button[aria-haspopup="dialog"]')) {
          if (!await trigger.evaluate(el=>el.getBoundingClientRect().height && !el.closest('details:not([open])'))) continue;
          const label = await trigger.evaluate(el=>el.getAttribute('aria-label')?.split(' —')[0]);
          if (!label || label==='Open calendar' || visitedFinance.has(label) || width!==1920) continue;
          await trigger.click();
          const options = '[role=dialog] [role=group][aria-label="'+label+'"] button';
          await page.waitForSelector(options,{visible:true});
          assert.ok(await page.$$eval(options,els=>els.every(el=>el.querySelector('small')?.textContent.trim())),label+' option captions');
          assert.ok(await page.$eval(options,el=>el.closest('[role=dialog]').querySelector('header p')?.textContent.trim()),label+' dialog subheader');
          await page.$eval(options,el=>Array.from(el.closest('[role=dialog]').querySelectorAll('button')).find(b=>b.textContent.trim()==='Back').click());
          await page.waitForSelector(options,{hidden:true});
          visitedFinance.add(label);
        }
        await returnToOverview(page);
      }
    }
    for (const label of ['What does this agreement cover?','Pledged as security?',
      'What is this asset used as security for?','Amount secured by this asset']) assert.ok(visitedFinance.has(label),label);
    console.log('PASS finance section navigation, mobile layout, separate notes and documents, and option captions');
    Object.assign(financeAnswers,{securityAmountBasis:'Amount stated',securityPurpose:'This asset’s finance agreement'});
    for (const [width,height] of [[1920,870],[1366,768],[390,844]]) {
      await page.setViewport({width,height});
      await openPaperwork('finance');
      await openSectionTile(page,'Security');
      await page.waitForSelector('fieldset[aria-label="Security"] input[placeholder="DD/MM/YYYY"]',{visible:true});
      await checkPaperworkScroll(page,financeDialog);
      assert.equal(await page.$eval('fieldset[aria-label="Security"] input[name="securityAmount"]',el=>el.placeholder),'Required to complete');
      if (width===390) continue;
      const layout=await page.$eval('fieldset[aria-label="Security"]',form=>{
        const body=form.closest('[class*="pagedBody"]');
        const rows=new Map();
        for (const field of form.children) {
          if (!field.offsetHeight || field.tagName==='LEGEND') continue;
          const top=field.offsetTop;
          rows.set(top,[...(rows.get(top) || []),field.previousElementSibling?.dataset.question]);
        }
        return {rows:[...rows.values()],fits:body.scrollHeight<=body.clientHeight+2};
      });
      assert.deepEqual(layout,{rows:[['pledged','securityPurpose'],['securityHolder','facility'],
        ['securityAmountBasis','securityAmount','released']],fits:true});
    }
    console.log('PASS security amount and release date share the final row without desktop scrolling');
    await page.setViewport({width:1920,height:1080});
    await openPaperwork('finance');
    await openSectionTile(page,'Security');
    const inlineDate = '[data-finance-slide] fieldset input[placeholder="DD/MM/YYYY"]';
    assert.equal(await page.evaluate(()=>document.querySelector('[data-finance-slide]').textContent.includes('Add another facility')),false);
    await page.type(inlineDate,'02/12/2026');
    await page.keyboard.press('Tab');
    assert.equal(financeAnswers.pledged,'Yes');
    assert.equal(financeAnswers.released,undefined);
    await returnToOverview(page);
    await openSectionTile(page,'Security');
    assert.equal(await page.$eval(inlineDate,el=>el.value),'02/12/2026');
    assert.match(await page.$eval('[data-finance-slide]',el=>el.textContent),/Released/);
    assert.ok(await page.$('[data-finance-slide] input[placeholder="e.g. ABSA + Nedbank"]'));
    assert.equal(financeAnswers.pledged,'No');
    assert.equal(financeAnswers.released,'2026-12-02');
    assert.equal(assets[0].specsJson.financeStatus,'yes');
    assert.equal(assets[0].specsJson.financeCurrentOutstandingExVat,12345.67);
    console.log('PASS saving an inline security release and reopening its details independently of settlement');
    // A fresh record starts with status and only reveals the applicable topics after saving.
    assets[0].specsJson = {};
    delete assets[0].isFinanced;
    for (const key of Object.keys(financeAnswers)) delete financeAnswers[key];
    await openPaperwork('finance');
    assert.deepEqual(await page.$$eval('[data-finance-section]',els=>els.map(el=>el.dataset.financeSection)),['Finance status']);
    await openSectionTile(page,'Finance status');
    const statusGroup = '[role=group][aria-label="Finance status"]';
    assert.deepEqual(await page.$$eval(statusGroup+' button',buttons=>buttons.map(button=>button.title)),
      ['Financed','Finance paid off','Bought outright','Not applicable']);
    await page.click(statusGroup+' button[title="Not applicable"]');
    const reasonGroup = '[role=group][aria-label="Why is this asset on your register?"]';
    await page.waitForSelector(reasonGroup);
    await page.click(reasonGroup+' button[title="Rented from someone else"]');
    await click(page,'Save status');
    await page.waitForFunction(()=>document.querySelector('[data-finance-section="Finance status"] small')?.textContent==='Rented in');
    assert.equal(assets[0].specsJson.financeUseReason,'rented');
    assert.equal(await page.$('[data-finance-section="Repayments"]'),null);
    await openPaperwork();
    await page.waitForFunction(()=>document.querySelector('[data-asset-paperwork] [data-manage-action="finance"] small')?.textContent.trim()==='Rented in');
    const financeProgress=await page.waitForSelector('[data-asset-paperwork] [data-manage-action="finance"] b');
    assert.equal(await financeProgress.evaluate(el=>el.textContent),'100%');
    await openPaperwork('finance');
    await openSectionTile(page,'Finance status');
    await page.click('[role=group][aria-label="Finance status"] button[title="Financed"]');
    await click(page,'Save status');
    await returnToOverview(page);
    await page.waitForSelector('[data-finance-section="Finance status"][data-state="complete"]');
    await openSectionTile(page,'Agreement details');
    assert.equal(await page.$('button[aria-label^="Outstanding balance VAT"]'),null);
    await page.click('button[aria-label^="What does this agreement cover?"]');
    await click(page,'This asset only');
    await click(page,'Save type');
    await returnToOverview(page);
    await openSectionTile(page,'Agreement details');
    await page.click('button[aria-label^="How often do you pay?"]');
    const frequencyChoices=await page.waitForSelector('[role="group"][aria-label="How often do you pay?"]');
    assert.equal(await frequencyChoices.$('button[title="Seasonal"]'),null);
    assert.ok(await frequencyChoices.$('button[title="Other"]'));
    await click(page,'Monthly');
    await click(page,'Save choice');
    const monthlyAmount=await financeInput('Monthly instalment');
    await monthlyAmount.click({clickCount:3});
    await monthlyAmount.type('11500');
    await returnToOverview(page);
    assert.equal(repayments.plan.frequency,'Monthly');
    assert.equal(Number(repayments.plan.instalment),10000);
    await openStatement();
    await enterStatement('42500','01/01/2026');
    assert.equal(repayments.statement.amount,'42500');
    await openPaperwork('finance');
    await openSectionTile(page,'Agreement details');
    await page.click('button[aria-label^="What does this agreement cover?"]');
    facilityFixture={id:'',members:['1'],version:'',balance:'',day:''};
    await click(page,'Several assets');
    await click(page,'Save type');
    await page.waitForSelector('button[aria-label^="How often do you pay?"]');
    assert.equal(await page.$(groupDialog),null);
    assert.ok(await financeInput('Monthly instalment'));
    await page.click('button[aria-label^="How often do you pay?"]');
    await click(page,'Weekly');
    await click(page,'Save choice');
    const weeklyAmount=await financeInput('Weekly instalment');
    await weeklyAmount.type('1150');
    await returnToOverview(page);
    assert.deepEqual(facilityFixture.members,['1']);
    assert.equal(repayments.plan.frequency,'Weekly');
    assert.equal(Number(repayments.plan.instalment),1000);
    await openSectionTile(page,'Agreement terms');
    const sharedTerm=await financeInput('Finance term (months)');
    await sharedTerm.type('36');
    assert.match(await agreementForm(),/Weekly instalment/);
    await returnToOverview(page);
    assert.equal(repayments.plan.term,'36');
    await openSectionTile(page,'Shared facility');
    await click(page,'Choose another asset');
    await page.waitForSelector(groupDialog+' [data-asset-choice-row]');
    await page.click(groupDialog+' [data-asset-choice-row]:has(input:not(:disabled))');
    await click(page,'Done');
    assert.doesNotMatch(await agreementForm(),/Facility balance|Statement date/);
    await returnToOverview(page);
    await openStatement();
    await enterStatement('9500','02/01/2026');
    assert.equal(facilityFixture.balance,'9500');
    assert.equal(facilityFixture.members.length,2);
    assert.equal(repayments.plan.frequency,'Weekly');
    assert.equal(repayments.plan.term,'36');
    // Facility details can be newer than the asset's cached copy. Discarding an edit is read-only.
    facilityFixture.details={financierName:'Group lender',financeReferenceNumber:'Group reference'};
    await openPaperwork('finance');
    await openSectionTile(page,'Agreement terms');
    const groupLoan=await financeInput('Original loan amount');
    await groupLoan.type('150000');
    await returnToOverview(page);
    assert.equal(facilityFixture.terms.original,'150000');
    await openStatement();
    await page.click(correctionVat);
    const balanceToDiscard=await statementAmount();
    assert.equal(await balanceToDiscard.evaluate(input=>input.value),'9 500');
    const beforeDiscard = mutations.length;
    await balanceToDiscard.click({clickCount:3});
    await balanceToDiscard.type('12000');
    await page.click(statementDialog+' [aria-label="Close statement balance"]');
    await page.waitForSelector(statementDialog,{hidden:true});
    await page.click(statementLink);
    await page.waitForSelector(statementDialog,{visible:true});
    await page.click(correctionVat);
    assert.equal(await (await statementAmount()).evaluate(input=>input.value),'9 500');
    await page.keyboard.press('Escape');
    await page.waitForSelector(statementDialog,{hidden:true});
    await page.click('button[aria-label="Back to paperwork"]');
    await page.waitForSelector('[data-finance-overview]');
    await page.click('button[aria-label="Back to paperwork"]');
    await page.waitForSelector('[data-asset-paperwork] [data-manage-action="finance"]');
    await delay(1500);
    assert.equal(mutations.length,beforeDiscard,'Discarding a shared facility must not save to the asset or its peers');
    console.log('PASS progressive finance sections, explicit saves and shared facility discard');
    insuranceAnswers = {insuranceStatus:'Not insured',coverProfile:'tractor',...siteContext(assets[0],'')};
    await openPaperwork('insurance');
    const tileNames=()=>page.$$eval('[data-insurance-section]',els=>els.map(el=>el.dataset.insuranceSection));
    assert.deepEqual(await tileNames(),['Insurance status','Claims history']);
    assert.equal(await page.$eval('[data-insurance-section="Insurance status"]',el=>el.dataset.state),'partial',
      'An unconfirmed database default is not a recorded answer');
    assert.equal(await page.$eval('[data-insurance-section="Claims history"]',el=>el.dataset.state),'optional');
    async function insuranceStatus(choice) {
      await openSectionTile(page,'Insurance status','insurance');
      const options='[role=group][aria-label="Insurance status"] button';
      assert.ok(await page.$$eval(options,els=>els.every(el=>el.querySelector('small')?.textContent)));
      await page.click(options+'[title="'+choice+'"]');
      await click(page,'Save status');
      await page.waitForSelector(options,{hidden:true});
      await returnToOverview(page,'insurance');
    }
    const chooseListing=async choice=>{
      await openSectionTile(page,'Policy schedule','insurance');
      await page.click('button[aria-label^="How is it listed? —"]');
      const options='[role=group][aria-label="How is it listed?"] button';
      assert.deepEqual(await page.$$eval(options,buttons=>buttons.map(button=>button.title)),
        ['Individually','Listed together with other assets']);
      if (insuranceAnswers.listing==='Unknown') {
        assert.equal(await page.$(options+'[aria-pressed="true"]'),null);
        assert.ok(await page.$eval(options,button=>Array.from(button.closest('[role=dialog]').querySelectorAll('button'))
          .find(action=>action.textContent==='Save choice').disabled));
      }
      assert.ok(await page.$$eval(options,els=>els.every(el=>el.querySelector('small')?.textContent)));
      await page.click(options+'[title="'+choice+'"]');
      await click(page,'Save choice');
      await returnToOverview(page,'insurance');
    };
    await insuranceStatus('Not insured');
    await openPaperwork('insurance');
    assert.equal(await page.$eval('[data-insurance-section="Insurance status"]',el=>el.dataset.state),'complete');
    assert.deepEqual(await tileNames(),['Insurance status','Notes','Documents','Claims history']);
    await openSectionTile(page,'Notes','insurance');
    await page.type('[aria-label="Notes"] textarea','Review at renewal');
    await returnToOverview(page,'insurance');
    assert.equal(insuranceAnswers.insuranceNote,'Review at renewal');
    await insuranceStatus('Insured');
    assert.ok((await tileNames()).includes('Policy schedule'));
    await openSectionTile(page,'Policy details','insurance');
    await assertPulse(page,'owner-insurance');
    await checkPaperworkDatePicker('fieldset[aria-label="Policy details"]');
    await returnToOverview(page,'insurance');
    insuranceAnswers.listing='Unknown'; // A previously saved policy awaiting confirmation.
    await openPaperwork('insurance');
    await chooseListing('Individually');
    assert.equal(insuranceAnswers.listing,'Individually');
    assert.ok((await tileNames()).includes('Sum insured'));
    assert.ok(!(await tileNames()).includes('Group cover'));
    await openSectionTile(page,'Sum insured','insurance');
    await page.type('[aria-label="Sum insured"] input[inputmode=decimal]','0');
    await returnToOverview(page,'insurance');
    assert.equal(insuranceAnswers.scheduledAmount,'0');
    await openSectionTile(page,'Policy schedule','insurance');
    await page.click('button[aria-label^="How is it listed? —"]');
    await click(page,'Listed together with other assets');
    await click(page,'Save choice');
    const scheduleAssets='[data-insurance-schedule-assets]';
    assert.equal(await page.$eval(scheduleAssets+' strong',el=>el.textContent),'1 asset selected');
    await click(page,'Choose another asset');
    const groupPicker='[role=dialog][aria-labelledby="insurance-schedule-assets"]';
    assert.ok(await page.$(groupPicker+' input[type=checkbox]:checked:disabled'));
    await page.type(groupPicker+' input[aria-label="Search assets"]','Vehicle 02');
    await page.click(groupPicker+' input[type=checkbox]:enabled');
    await click(page,'Done');
    assert.deepEqual(await page.$$eval(scheduleAssets+' li',els=>els.map(el=>el.textContent)),['Vehicle 01','+1 more']);
    assert.equal(await page.$eval(scheduleAssets,el=>el.dataset.state),'complete');
    assert.equal(await page.$('fieldset[aria-label="Grouped assets"] legend'),null);
    await click(page,'Edit selection');
    assert.doesNotMatch(await page.$eval(groupPicker,el=>el.textContent),/Select all shown/);
    await click(page,'Clear selection');
    await click(page,'Cancel');
    assert.match(await page.$eval('fieldset[aria-label="Grouped assets"]', el => el.textContent), /2 assets selected/);
    await returnToOverview(page,'insurance');
    assert.equal(insuranceAnswers.groupAssetIds,'1,2');
    await openSectionTile(page,'Policy schedule','insurance');
    assert.equal(await page.$eval(scheduleAssets+' strong',el=>el.textContent),'2 assets selected');
    const scheduleViewport=page.viewport();
    // Compare the two custom layouts with a regular insurance form at the same viewport.
    async function insuranceFormSizes(fieldLabel) {
      const sizes = [];
      const viewport = page.viewport();
      const field = await financeInput(fieldLabel);
      for (const width of [1920, 390]) {
        await page.setViewport({width, height: width === 390 ? 844 : 1080});
        sizes.push(await field.evaluate(async input => {
          await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
          const dialog = input.closest('[role=dialog]');
          const label = getComputedStyle(input.labels[0].querySelector('span'));
          const header = dialog.querySelector('[data-paperwork-header] h3');
          return {
            width: Math.round(dialog.getBoundingClientRect().width),
            titleSize: getComputedStyle(header).fontSize,
            labelSize: label.fontSize,
            labelWeight: label.fontWeight,
            labelSpacing: label.letterSpacing,
            labelCase: label.textTransform,
            inputSize: getComputedStyle(input).fontSize,
            inputHeight: input.offsetHeight,
          };
        }));
      }
      await page.setViewport(viewport);
      return sizes;
    }
    const standardInsuranceSize = await insuranceFormSizes('Schedule item');
    for (const width of [1920,390]) {
      await page.setViewport({width,height:width===390 ? 844 : 1080});
      await page.waitForFunction((selector,width)=>{
        const card=document.querySelector(selector);
        const bounds=card.getBoundingClientRect();
        const chips=card.querySelector('ul').getBoundingClientRect();
        const action=card.querySelector('button').getBoundingClientRect();
        const beside=action.left>=chips.right;
        const below=action.top>=chips.bottom;
        return card.scrollWidth<=card.clientWidth+1 && bounds.left>=-1 && bounds.right<=innerWidth+1 &&
          action.left>=bounds.left && action.right<=bounds.right+1 && (beside || (width===390 && below));
      },{},scheduleAssets,width);
      await page.screenshot({path:path.join(output,'insurance-schedule-assets-'+width+'.png')});
    }
    await page.setViewport(scheduleViewport);
    await returnToOverview(page,'insurance');
    assert.ok((await tileNames()).includes('Group cover'));
    assert.ok(!(await tileNames()).includes('Sum insured'));
    await openSectionTile(page,'Group cover','insurance');
    const groupLayout='[data-insurance-layout="Group cover"]';
    const groupSizes=await insuranceFormSizes('Group reference');
    for (const [i,size] of groupSizes.entries()) {
      for (const key of ['width','titleSize','inputSize','inputHeight']) assert.equal(size[key],standardInsuranceSize[i][key],key);
      assert.equal(size.labelCase,'none');
    }
    assert.equal(await page.$eval(groupLayout+' header span',el=>el.textContent),'2 assets');
    assert.match(await page.$eval('[data-group-share]',el=>el.textContent),/Vehicle 01/);
    assert.equal(await page.$('[data-group-share] select'),null);
    assert.equal(await page.$eval(groupLayout,el=>el.textContent.includes('Group insurance limit')),false);
    assert.equal(await (await financeInput('Group reference')).evaluate(el=>el.placeholder),'e.g. Fleet A');
    await returnToOverview(page,'insurance');
    assert.equal(insuranceAnswers.group || '','');
    assert.match(await page.$eval('[data-insurance-section="Group cover"]',el=>el.textContent),/Group limit · Not recorded/);
    await openSectionTile(page,'Group cover','insurance');
    await page.click('[role=switch][aria-label="Group premium billed annually"]');
    await (await financeInput('Group premium')).type('7200');
    const shareVat='[data-group-share] [role=switch]';
    await (await financeInput('Insured for')).type('700000');
    assert.match(await page.$eval(shareVat,el=>el.textContent),/Incl. VAT/);
    await page.click(shareVat);
    assert.match(await page.$eval(shareVat,el=>el.textContent),/Excl. VAT/);
    await page.click(shareVat);
    assert.match(await page.$eval(shareVat,el=>el.textContent),/Incl. VAT/);
    await page.screenshot({path:path.join(output,'insurance-group-cover.png')});
    await click(page,'+ Add group limit');
    assert.equal(await (await financeInput('Group reference')).evaluate(el=>el.labels[0].textContent),'Group reference (optional)');
    await (await financeInput('Group insurance limit')).type('0');
    await page.click('[data-paperwork-save]');
    await page.waitForFunction(()=>document.querySelector('[data-asset-paperwork] [role=alert]')?.textContent.includes('group reference'));
    assert.equal(insuranceAnswers.groupLimit || '','');
    assert.equal(await (await financeInput('Group reference')).evaluate(el=>el.getAttribute('aria-required')),'true');
    await (await financeInput('Group reference')).type('Fleet A');
    await page.click('[data-paperwork-save]');
    await page.waitForFunction(()=>document.querySelector('[data-asset-paperwork] [role=alert]')?.textContent.includes('exceeds the group limit'));
    assert.equal(insuranceAnswers.groupLimit || '','');
    const validLimit=await financeInput('Group insurance limit');
    await validLimit.click({clickCount:3});
    await validLimit.type('800000');
    await returnToOverview(page,'insurance');
    assert.equal(insuranceAnswers.groupLimit,'800000');
    assert.equal(insuranceAnswers.assetGroupAmount,'700000');
    assert.equal(insuranceAnswers.vatBasis,'Including VAT');
    assert.equal(insuranceAnswers.groupPremium,'7200');
    assert.equal(insuranceAnswers.groupPremiumPeriod,'Annual');
    await openSectionTile(page,'Policy details','insurance');
    assert.match(await page.$eval('[data-paperwork-header]',el=>el.textContent),/These assets share the same policy details/);
    assert.deepEqual(await insuranceFormSizes('Insurer name'), standardInsuranceSize, 'Policy details matches standard insurance sizing');
    await page.screenshot({path:path.join(output,'insurance-policy-details.png')});
    const policyHint='[data-premium="policyPremium"] small';
    assert.equal(await page.$eval(policyHint,el=>el.textContent),'Enter the monthly amount for the whole policy.');
    const savedInsurer = insuranceAnswers.insuranceInsurerName;
    const writesBeforeClose = mutations.length;
    await (await financeInput('Insurer name')).type('Unsaved insurer');
    await page.click('button[aria-label="Back to paperwork"]');
    await click(page,'Keep editing');
    assert.equal(await (await financeInput('Insurer name')).evaluate(el=>el.value.endsWith('Unsaved insurer')),true);
    for (const dismiss of ['close','escape']) {
      await page.click('button[aria-label="Back to paperwork"]');
      const close='button[aria-label="Close and keep editing"]';
      await page.waitForSelector(close,{visible:true});
      if (dismiss==='close') await page.click(close);
      else await page.keyboard.press('Escape');
      await page.waitForSelector(close,{hidden:true});
      assert.ok(await (await financeInput('Insurer name')).evaluate(el=>el.value.endsWith('Unsaved insurer')));
    }
    await page.keyboard.press('Escape');
    await click(page,'Discard changes');
    await page.waitForSelector('[data-insurance-overview]',{visible:true});
    assert.equal(mutations.length,writesBeforeClose,'Leaving a grouped policy edit must not write to any asset');
    await openSectionTile(page,'Policy details','insurance');
    assert.equal(await (await financeInput('Insurer name')).evaluate(el=>el.value),savedInsurer || '');
    await (await financeInput('Insurer name')).type('Saved insurer');
    await (await financeInput('Policy number')).type('P-101');
    await (await financeInput('Renewal date')).type('08/01/2099');
    await (await financeInput('Total policy premium')).type('3000.75');
    await page.click('[aria-label="Total policy premium billed annually"]');
    assert.equal(await page.$eval(policyHint,el=>el.textContent),'Enter the annual amount for the whole policy.');
    await returnToOverview(page,'insurance');
    assert.ok(insuranceAnswers.insuranceInsurerName.endsWith('Saved insurer'));
    assert.equal(insuranceAnswers.insuranceRenewalDate,'2099-01-08');
    assert.equal(insuranceAnswers.policyPremium,'3000.75');
    assert.equal(insuranceAnswers.policyPremiumPeriod,'Annual');
    await chooseListing('Individually');
    await openSectionTile(page,'Policy schedule','insurance');
    await page.click('button[aria-label^="Policy sections and covers —"]');
    const coverOptions='[role=group][aria-label="Policy sections and covers"] button';
    assert.ok(await page.$$eval(coverOptions,els=>els.every(el=>el.querySelector('small')?.textContent)));
    await page.click(coverOptions+'[title="Agricultural motor"]');
    await click(page,'Save cover');
    async function chooseAgriculturalDetail(label, choice) {
      await page.click('button[aria-label^="'+label+' —"]');
      await page.click('[role=group][aria-label="'+label+'"] button[title="'+choice+'"]');
    }
    const level='Agricultural motor cover level', basis='Limit basis';
    await chooseAgriculturalDetail(level,'Comprehensive');
    await click(page,'Save choice');
    await page.waitForSelector('[data-insurance-overview]');
    await openSectionTile(page,'Sum insured','insurance');
    const insuredRow=await page.$eval('[aria-label="Sum insured"] [role=switch]',toggle=>{
      const row=toggle.parentElement.parentElement;
      const amount=row.querySelector('input');
      return {fill:getComputedStyle(row).backgroundColor,amountBorder:amount && getComputedStyle(amount.parentElement).borderTopWidth,
        sameRow:amount && Math.abs(amount.getBoundingClientRect().top+amount.getBoundingClientRect().height/2-
          toggle.getBoundingClientRect().top-toggle.getBoundingClientRect().height/2)<3};
    });
    assert.deepEqual(insuredRow,{fill:'rgb(255, 255, 255)',amountBorder:'0px',sameRow:true});
    await setVat(page,'Sum insured VAT',true);
    const insuredAmount=await page.waitForSelector('[aria-label="Sum insured"] input[inputmode=decimal]');
    await insuredAmount.click({clickCount:3});
    await insuredAmount.type('700000');
    await returnToOverview(page,'insurance');
    await openSectionTile(page,'Valuation, excess & premium','insurance');
    assert.match(await page.$eval('[data-paperwork-header]',el=>el.textContent),/Vehicle 01/);
    const assetPremium=await financeInput('Asset premium');
    await assetPremium.type('425.5');
    await assetPremium.evaluate(input=>input.blur());
    assert.equal(await assetPremium.evaluate(input=>input.value),'425.50');
    assert.ok(await page.$eval('[data-premium="assetPremium"]',el=>Math.abs(el.offsetWidth-el.parentElement.clientWidth)<=2),
      'Asset premium spans the form');
    await page.screenshot({path:path.join(output,'insurance-valuation-premium.png')});
    const valuation='How does your policy value this asset?';
    await page.type('input[name="excess"]','10000');
    assert.equal(await page.$eval('input[name="excess"]', el => el.value), '10 000');
    for (const key of ['excess','liabilityLimit']) {
      const prefix=await page.$eval('input[name="'+key+'"]',input=>{
        const mark=input.previousElementSibling;
        return {text:mark?.textContent,weight:mark ? Number(getComputedStyle(mark).fontWeight) : 0};
      });
      assert.equal(prefix.text,'R');
      assert.ok(prefix.weight>=700);
    }
    await chooseAgriculturalDetail(valuation,'Market value');
    await click(page,'Use choice');
    await returnToOverview(page,'insurance');
    assert.equal(insuranceAnswers.basis,'Market value');
    assert.equal(insuranceAnswers.excess,'R 10 000');
    assert.equal(Number(insuranceAnswers.assetPremium),425.5);
    assert.equal(insuranceAnswers.assetPremiumPeriod,'Monthly');
    for (const width of [1920,1366,390]) {
      await page.setViewport({width,height:900});
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
      for (const [topic,price] of [['Valuation, excess & premium','R 425.50/month'],['Policy details','R 3 000.75/year']]) {
        const summary=await page.$eval('[data-insurance-section="'+topic+'"] small',el=>({
          text:el.textContent, fits:el.scrollWidth<=el.clientWidth+1 && el.scrollHeight<=el.clientHeight+1,
        }));
        assert.ok(summary.text.includes(price),summary.text);
        assert.ok(summary.fits,width+'px shows the entire '+topic+' summary');
      }
    }
    await page.setViewport({width:1920,height:1080});
    const limitDialog='[role=dialog]:has(> footer button[data-cover-terms-save])';
    async function openCoverLimit() {
      await openSectionTile(page,'Cover terms','insurance');
      await page.waitForSelector(limitDialog+' details:first-of-type[open]');
    }
    async function saveCoverToOverview() {
      await page.click('[data-cover-terms-save]');
      await page.waitForSelector('[data-insurance-overview]');
    }
    await openCoverLimit();
    assert.match(await page.$eval(limitDialog,el=>el.textContent),/Valuation basisMarket value/);
    assert.match(await page.$eval(limitDialog,el=>el.textContent),/Asset excessR 10 000/);
    assert.match(await page.$eval(limitDialog,el=>el.textContent),/Asset sum insuredR 700 000 incl\. VAT/);
    await chooseAgriculturalDetail(basis,'Full value');
    assert.match(await page.$eval(limitDialog+' details[open]',el=>el.textContent),/Recorded sum insured R 700 000 incl\. VAT/);
    await chooseAgriculturalDetail(basis,'First loss');
    const amountInput=limitDialog+' input[name="limit"]';
    const percentInput=limitDialog+' input[name="percent"]';
    await page.waitForSelector(amountInput,{visible:true});
    assert.equal(await page.$(percentInput),null);
    for (const width of [1920,390]) {
      await page.setViewport({width,height:width===1920 ? 1080 : 844});
      await page.waitForFunction((selector,width)=>{
        const dialog=document.querySelector(selector);
        const footer=dialog?.querySelector('footer');
        const apply=footer?.querySelector('button[type=submit]');
        if (!apply) return false;
        const rect=apply.getBoundingClientRect();
        return dialog.scrollWidth<=dialog.clientWidth+1 && rect.left>=0 && rect.right<=innerWidth+1 &&
          (width<500 || rect.width<footer.getBoundingClientRect().width/3);
      },{},limitDialog,width);
      assert.ok(await page.$eval(amountInput,el=>parseFloat(getComputedStyle(el).borderRadius)>0));
      await page.screenshot({path:path.join(output,'agricultural-motor-terms-'+width+'.png')});
    }
    await page.click(limitDialog+' button[aria-label="Percentage"]');
    assert.equal(await page.$(amountInput),null);
    await page.type(percentInput,'101');
    await page.click('[data-cover-terms-save]');
    assert.equal(await page.$eval(percentInput,el=>el.getAttribute('aria-invalid')),'true');
    await page.click(percentInput,{clickCount:3});
    await page.keyboard.press('Backspace');
    await page.type(percentInput,'12,5');
    rejectCoverSave=true;
    await page.click('[data-cover-terms-save]');
    await page.waitForSelector(limitDialog+' [role=alert]');
    assert.equal(await page.$('[data-insurance-overview]'),null);
    assert.equal(await page.$eval(percentInput,el=>el.value),'12.5');
    await saveCoverToOverview();
    assert.deepEqual(JSON.parse(insuranceAnswers.coverTerms),[{cover:'Agricultural motor',basis:'First loss',percent:'12.5'}]);
    await page.setViewport({width:1920,height:1080});
    await openCoverLimit();
    assert.equal(await page.$eval(percentInput,el=>el.value),'12.5');
    assert.equal(await page.$(amountInput),null);
    await page.click(limitDialog+' button[aria-label="Rand"]');
    await page.type(amountInput,'50000');
    await saveCoverToOverview();
    assert.equal(insuranceAnswers.cover,'Agricultural motor');
    assert.equal(insuranceAnswers.agriculturalMotorLevel,'Comprehensive');
    assert.deepEqual(JSON.parse(insuranceAnswers.coverTerms),[{cover:'Agricultural motor',basis:'First loss',percent:'12.5',limit:'50000'}]);
    await openPaperwork('insurance');
    await openCoverLimit();
    assert.match(await page.$eval(limitDialog+' details[open] summary',el=>el.textContent),/First loss · R 50 000 · 12.5%/);
    assert.equal(await page.$eval(amountInput,el=>el.value),'50 000');
    assert.equal(await page.$eval(percentInput,el=>el.value),'12.5');
    await page.type(limitDialog+' input[name="declared"]','60000');
    await chooseAgriculturalDetail(basis,'Full value');
    await click(page,'Keep existing limit');
    await saveCoverToOverview();
    assert.deepEqual(JSON.parse(insuranceAnswers.coverTerms),[{cover:'Agricultural motor',basis:'Full value',percent:'12.5',limit:'50000',declared:'60000'}]);
    await openCoverLimit();
    await chooseAgriculturalDetail(basis,'No separate limit shown');
    await click(page,'Clear existing limit');
    await saveCoverToOverview();
    assert.deepEqual(JSON.parse(insuranceAnswers.coverTerms),[{cover:'Agricultural motor',basis:'No separate limit shown'}]);
    await openCoverLimit();
    await chooseAgriculturalDetail(basis,'Specific limit');
    await page.type(amountInput,'100000');
    await saveCoverToOverview();
    assert.equal(JSON.parse(insuranceAnswers.coverTerms)[0].limit,'100000');
    await openSectionTile(page,'Policy schedule','insurance');
    await chooseAgriculturalDetail(level,'Third party only');
    await click(page,'Save choice');
    await page.waitForSelector('[data-insurance-overview]');
    assert.ok(!(await tileNames()).includes('Sum insured'),'Liability-only cover omits asset value');
    await openSectionTile(page,'Valuation, excess & premium','insurance');
    await financeInput('Liability limit');
    await returnToOverview(page,'insurance');
    await openSectionTile(page,'Cover terms','insurance');
    assert.equal(await page.$(limitDialog+' input[name="declared"]'),null);
    await page.click(limitDialog+' details:has(textarea[name="wording"]) summary');
    await page.type(limitDialog+' textarea[name="wording"]','Test wording');
    await click(page,'Add cover excess');
    await page.type(limitDialog+' input[name="excess"]','5% of the claim, minimum R 2 500');
    assert.equal(await page.$eval(limitDialog+' input[name="excess"]',el=>el.previousElementSibling),null);
    await page.select(limitDialog+' select:has(option[value="Additional"])','Additional');
    await saveCoverToOverview();
    assert.deepEqual(JSON.parse(insuranceAnswers.coverTerms),[{cover:'Agricultural motor',wording:'Test wording',excess:'5% of the claim, minimum R 2 500',excessMode:'Additional'}]);
    await openPaperwork('insurance');
    assert.equal(await page.$eval('[data-insurance-section="Notes"] small',el=>el.textContent),'Review at renewal');
    await insuranceStatus('Unknown');
    assert.equal(await page.$eval('[data-insurance-section="Insurance status"]',el=>el.dataset.state),'deferred');
    await insuranceStatus('Not applicable');
    assert.deepEqual(await tileNames(),['Insurance status','Notes','Documents','Claims history']);
    console.log('PASS owner insurance sections, explicit status, notes, documents, group and individual listing, zero and liability-only cover');
    assert.deepEqual(errors,[]);
    console.log('PASS details pages, visible controls, no scrolling at 1920/1366/430, back navigation, 106% tracking setup including 125% browser sizing, visible pairing headings, app sharing, back navigation and no accidental mutations');
  } finally {
    if(browser)await browser.close();
    if(server&&server.exitCode===null){const stopped=new Promise(resolve=>server.once('exit',resolve));server.kill('SIGTERM');await stopped;}
    if(fixtureCreated)await fs.rm(fixture,{recursive:true,force:true});
    await fs.rm(path.join(root,'.next/types/app/compact-details-validation'),{recursive:true,force:true});
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
