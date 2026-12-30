import loadTs from './helpers/load-ts.cjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

const TEMPLATE_OPTIONS = [
  { id: 'showcase', photoCount: 4 },
  { id: 'price-focus', photoCount: 1 },
  { id: 'photo-first', photoCount: 1 },
  { id: 'classic', photoCount: 1 },
  { id: 'minimal', photoCount: 1 },
  { id: 'duo-split', photoCount: 2 },
  { id: 'gallery-three', photoCount: 3 },
  { id: 'catalogue-grid', photoCount: 4 },
];

const DEFAULT_COLORS = {
  primary: '#165340',
  secondary: '#0d3329',
  accent: '#f2b84b',
};

async function loadRenderer() {
  const source = await read('lib/marketplace-ad-renderer.ts');
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  const dependencies = {
    './ad-price': loadTs('lib/ad-price.ts'),
    './ad-layout': loadTs('lib/ad-layout.ts'),
    './ad-custom-renderer': loadTs('lib/ad-custom-renderer.ts'),
    './selling-price': loadTs('lib/selling-price.ts'),
    './ad-studio': {
      AD_TEMPLATE_OPTIONS: TEMPLATE_OPTIONS,
      DEFAULT_AD_BRAND_COLORS: DEFAULT_COLORS,
    },
    './marketplace': {
      calculateMarketplaceDealRating: () => ({ rating: 'fair' }),
    },
  };
  const requireDependency = (specifier) => {
    if (Object.prototype.hasOwnProperty.call(dependencies, specifier)) return dependencies[specifier];
    throw new Error(`Unexpected test dependency: ${specifier}`);
  };
  new Function('exports', 'module', 'require', output)(module.exports, module, requireDependency);
  return module.exports;
}

function fontSize(font) {
  return Number.parseFloat(String(font).match(/([\d.]+)px/)?.[1] ?? '0');
}

function fontWeight(font) {
  return Number.parseInt(String(font).match(/^\s*(\d+)/)?.[1] ?? '400', 10);
}

function measuredWidth(value, font) {
  const size = fontSize(font) || 16;
  return String(value).length * size * .52;
}

function destinationRect(args) {
  if (args.length === 4) {
    return { x: args[0], y: args[1], width: args[2], height: args[3] };
  }
  if (args.length === 8) {
    return { x: args[4], y: args[5], width: args[6], height: args[7] };
  }
  throw new Error(`Unexpected drawImage argument count: ${args.length}`);
}

function createTraceCanvas() {
  const calls = {
    drawImage: [],
    fillText: [],
    fillRect: [],
    roundRect: [],
  };
  const stateKeys = [
    'font',
    'fillStyle',
    'strokeStyle',
    'textAlign',
    'textBaseline',
    'globalAlpha',
    'lineWidth',
    'shadowColor',
    'shadowBlur',
    'shadowOffsetX',
    'shadowOffsetY',
    'lineCap',
    'lineJoin',
  ];
  const context = {
    font: '400 16px Montserrat, Arial, sans-serif',
    fillStyle: '#000000',
    strokeStyle: '#000000',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
    lineWidth: 1,
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    lineCap: 'butt',
    lineJoin: 'miter',
    imageSmoothingEnabled: false,
    imageSmoothingQuality: 'low',
  };
  const stateStack = [];
  context.save = () => {
    stateStack.push(Object.fromEntries(stateKeys.map((key) => [key, context[key]])));
  };
  context.restore = () => {
    const saved = stateStack.pop();
    if (saved) Object.assign(context, saved);
  };
  context.clearRect = () => {};
  context.beginPath = () => {};
  context.closePath = () => {};
  context.clip = () => {};
  context.fill = () => {};
  context.stroke = () => {};
  context.moveTo = () => {};
  context.lineTo = () => {};
  context.arc = () => {};
  context.fillRect = (x, y, width, height) => calls.fillRect.push({ x, y, width, height, fillStyle: context.fillStyle });
  context.roundRect = (x, y, width, height, radius) => calls.roundRect.push({ x, y, width, height, radius });
  context.createLinearGradient = () => ({ addColorStop() {} });
  context.measureText = (value) => ({ width: measuredWidth(value, context.font) });
  context.fillText = (value, x, y) => calls.fillText.push({
    value: String(value),
    x,
    y,
    font: context.font,
    fontSize: fontSize(context.font),
    fontWeight: fontWeight(context.font),
    measuredWidth: measuredWidth(value, context.font),
    fillStyle: context.fillStyle,
    textAlign: context.textAlign,
    globalAlpha: context.globalAlpha,
  });
  context.drawImage = (image, ...args) => calls.drawImage.push({
    source: image.src,
    sourceWidth: image.naturalWidth || image.width,
    sourceHeight: image.naturalHeight || image.height,
    ...destinationRect(args),
  });

  return {
    canvas: {
      width: 0,
      height: 0,
      getContext: () => context,
    },
    context,
    calls,
  };
}

function withFakeImages(dimensions, run) {
  const OriginalImage = globalThis.Image;
  class FakeImage {
    decoding = 'async';
    crossOrigin = '';
    naturalWidth = 0;
    naturalHeight = 0;
    width = 0;
    height = 0;
    onload = null;
    onerror = null;
    #source = '';

    set src(value) {
      this.#source = value;
      const size = dimensions[value];
      queueMicrotask(() => {
        if (!size) {
          this.onerror?.(new Error(`No fake image for ${value}`));
          return;
        }
        this.naturalWidth = size.width;
        this.naturalHeight = size.height;
        this.width = size.width;
        this.height = size.height;
        this.onload?.();
      });
    }

    get src() {
      return this.#source;
    }
  }

  globalThis.Image = FakeImage;
  return Promise.resolve()
    .then(run)
    .finally(() => {
      if (OriginalImage === undefined) delete globalThis.Image;
      else globalThis.Image = OriginalImage;
    });
}

function contentFor(templateId, logoUrl = 'fake://logo-wide') {
  return {
    title: 'Extra Long Agricultural Material Handling Machine With Hydraulic Loading Equipment Package',
    year: 'N/A',
    usage: '12 345 hours',
    condition: 'Very good working condition',
    familyLabel: 'Agricultural material handling equipment',
    askingPriceExVat: 12_345_678,
    aim4priceValueExVat: 12_000_000,
    dealRating: 'fair',
    showDealRating: false,
    sellerName: 'Regional Account Manager With A Long Contact Name',
    sellerPhone: '0821234567',
    sellerCompany: 'The Western Cape Agricultural Equipment And Machinery Trading Company',
    imageUrls: ['fake://photo-1', 'fake://photo-2', 'fake://photo-3', 'fake://photo-4'],
    design: 'saved-brand',
    brand: {
      name: 'Test Brand Kit',
      templateId,
      logoUrl,
      primaryColor: '#165340',
      secondaryColor: '#0d3329',
      accentColor: '#f2b84b',
      businessName: 'The Western Cape Agricultural Equipment And Machinery Trading Company',
      contactName: 'Regional Account Manager With A Long Contact Name',
      phone: '0821234567',
      email: 'sales-team-for-agricultural-machinery@example-equipment.co.za',
      website: 'https://www.example-equipment.co.za/agricultural-machinery',
      language: 'en',
      vatLabel: 'plus-vat',
    },
  };
}

const IMAGE_DIMENSIONS = {
  'fake://logo-wide': { width: 1_200, height: 200 },
  'fake://logo-square': { width: 600, height: 600 },
  'fake://logo-tall': { width: 240, height: 900 },
  'fake://photo-1': { width: 1_600, height: 1_000 },
  'fake://photo-2': { width: 1_200, height: 900 },
  'fake://photo-3': { width: 900, height: 1_200 },
  'fake://photo-4': { width: 1_600, height: 900 },
};

const { dealerLayout } = loadTs('lib/ad-layout.ts');
const box = (x, y, width, height) => ({ x, y, width, height });
const EXPECTED_PHOTO_RECTS = {
  showcase: [box(0,0,1000,614), box(0,622,328,224), box(336,622,328,224), box(672,622,328,224)],
  'price-focus': [box(0,0,980,642)],
  'photo-first': [box(0,128,1600,558)],
  classic: [box(40,198,936,608)],
  minimal: [box(610,74,948,698)],
  'duo-split': [box(0,140,796,526), box(804,140,796,526)],
  'gallery-three': [box(0,0,1090,584), box(1098,0,502,288), box(1098,296,502,288)],
  'catalogue-grid': [box(538,62,515,355), box(1061,62,515,355), box(538,425,515,355), box(1061,425,515,355)],
};

function closeTo(actual, expected, message) {
  assert.ok(Math.abs(actual - expected) < .001, `${message}: expected ${expected}, received ${actual}`);
}

function assertRect(actual, expected, message) {
  closeTo(actual.x, expected.x, `${message} x`);
  closeTo(actual.y, expected.y, `${message} y`);
  closeTo(actual.width, expected.width, `${message} width`);
  closeTo(actual.height, expected.height, `${message} height`);
}

test('all eight saved-brand templates render their promised photo geometry with resilient long text', async () => {
  const { renderMarketplaceAdCanvas } = await loadRenderer();

  await withFakeImages(IMAGE_DIMENSIONS, async () => {
    for (const option of TEMPLATE_OPTIONS) {
      dealerLayout(contentFor(option.id).brand).photos.forEach((rect,index) => {
        assertRect(rect, EXPECTED_PHOTO_RECTS[option.id][index], option.id);
      });
      const trace = createTraceCanvas();
      const renderedTemplate = await renderMarketplaceAdCanvas(trace.canvas, contentFor(option.id), {
        includeImages: true,
        useBestPhotoFit: false,
      });

      assert.equal(renderedTemplate, option.id, `${option.id} should render without template fallback`);
      assert.equal(trace.canvas.width, 1600);
      assert.equal(trace.canvas.height, 900);

      const photoCalls = trace.calls.drawImage.filter((call) => call.source.startsWith('fake://photo-'));
      const { heading, contact } = dealerLayout(contentFor(option.id).brand);
      // A mismatched aspect ratio also draws a blurred, clipped backdrop.
      // The last draw for each URL is the actual, undistorted photo.
      const visible = Array.from(new Map(photoCalls.map(call => [call.source,call])).values());
      assert.equal(visible.length, option.photoCount);
      visible.forEach((call, index) => {
        const expected = EXPECTED_PHOTO_RECTS[option.id][index];
        assert.equal(call.source, 'fake://photo-' + (index+1));
        assert.ok(call.x >= expected.x && call.y >= expected.y);
        assert.ok(call.x + call.width <= expected.x + expected.width + .001);
        assert.ok(call.y + call.height <= expected.y + expected.height + .001);
        assert.ok(call.width === expected.width || call.height === expected.height);
        closeTo(call.x + call.width / 2, expected.x + expected.width / 2, 'photo centre x');
        closeTo(call.y + call.height / 2, expected.y + expected.height / 2, 'photo centre y');
        assert.ok(call.x >= 0 && call.y >= 0 && call.x + call.width <= 1600 && call.y + call.height <= 900);
      });

      const titleCalls = trace.calls.fillText.filter((call) => call.fontWeight === 860);
      assert.ok(titleCalls.length >= 1, `${option.id} should draw the listing title`);
      assert.ok(titleCalls.length <= (heading.height < 180 ? 3 : 5), option.id);
      assert.equal(titleCalls.map(call => call.value).join(' '), contentFor(option.id).title, option.id);
      assert.ok(titleCalls[0].y - titleCalls[0].fontSize * .82 >= heading.y - .001, option.id);
      const last = titleCalls.at(-1);
      assert.ok(last.y + last.fontSize * .18 <= heading.y + heading.height - 46 + .001, option.id);
      titleCalls.forEach((call) => {
        const maximumWidth = heading.width;
        assert.ok(call.measuredWidth <= maximumWidth + .001, `${option.id} title line should fit its safe width`);
        assert.ok(call.y >= heading.y && call.y < heading.y + heading.height - 30, `${option.id} title baseline should remain on canvas`);
      });

      const companyCalls = trace.calls.fillText.filter((call) => call.fontWeight === 850);
      assert.ok(companyCalls.length >= 1, `${option.id} should draw a fitted business name beside its logo`);
      assert.ok(companyCalls.length <= 2, `${option.id} business name should use at most two lines`);
      assert.ok(companyCalls.every((call) => call.fontSize >= 18), `${option.id} business name should remain readable`);

      const contactCalls = trace.calls.fillText.filter((call) =>
        call.value.startsWith('Regional Account')
        || call.value.startsWith('sales-team')
        || call.value.startsWith('www.example-equipment'),
      );
      assert.equal(contactCalls.length, 3, `${option.id} should keep the primary, email and website contact lines`);
      assert.ok(contactCalls.every((call) => call.fontSize >= 15), `${option.id} contact lines should remain legible`);
      assert.ok(contactCalls.every((call) => call.y >= contact.y && call.y <= contact.y + contact.height), `${option.id} contact lines should remain in their allocated area`);
      const phoneCalls = trace.calls.fillText.filter((call) => call.value === '082 123 4567');
      assert.equal(phoneCalls.length, 1, `${option.id} should keep the complete phone number visible`);
      assert.ok(phoneCalls[0].y >= contact.y && phoneCalls[0].y <= contact.y + contact.height);
      assert.ok(phoneCalls[0].measuredWidth <= contact.width);
      const credits = trace.calls.fillText.filter(call => /atasset|aim4price/i.test(call.value));
      assert.equal(credits.length, 1);
      assert.equal(credits[0].y, 873);

      assert.ok(!trace.calls.fillText.some((call) => ['Low price', 'Great price', 'Fair price', 'High price', 'No rating'].includes(call.value)), `${option.id} should honor hidden ratings`);
      assert.ok(!trace.calls.fillText.some((call) => /^[1-4]$/.test(call.value)), `${option.id} should not draw photo-number badges`);
      assert.ok(trace.calls.fillText.some((call) => call.value === 'Powered by atASSET'), `${option.id} should retain the atASSET credit`);
    }
  });
});

test('square, wide and tall logos are centered and contained in every dedicated template logo space', async () => {
  const { renderMarketplaceAdCanvas } = await loadRenderer();
  const logoCases = [
    { source: 'fake://logo-wide', ratio: 6 },
    { source: 'fake://logo-square', ratio: 1 },
    { source: 'fake://logo-tall', ratio: 240 / 900 },
  ];

  await withFakeImages(IMAGE_DIMENSIONS, async () => {
    for (const option of TEMPLATE_OPTIONS) {
      const { dealer } = dealerLayout(contentFor(option.id).brand);
      const slot = box(dealer.x, dealer.y + (dealer.height-92)/2, Math.min(210, dealer.width*.43), 92);

      for (const logoCase of logoCases) {
        const trace = createTraceCanvas();
        await renderMarketplaceAdCanvas(trace.canvas, contentFor(option.id, logoCase.source), {
          includeImages: true,
          useBestPhotoFit: false,
        });
        const logoCall = trace.calls.drawImage.find((call) => call.source === logoCase.source);
        assert.ok(logoCall, `${option.id} should draw ${logoCase.source}`);
        closeTo(logoCall.width / logoCall.height, logoCase.ratio, `${option.id} should preserve ${logoCase.source} aspect ratio`);
        assert.ok(logoCall.x >= slot.x + 12 - .001, `${option.id} logo should respect horizontal padding`);
        assert.ok(logoCall.x + logoCall.width <= slot.x + slot.width - 12 + .001, `${option.id} logo should stay within slot width`);
        assert.ok(logoCall.y >= slot.y + 10 - .001, `${option.id} logo should respect vertical padding`);
        assert.ok(logoCall.y + logoCall.height <= slot.y + slot.height - 10 + .001, `${option.id} logo should stay within slot height`);
        closeTo(logoCall.x + logoCall.width / 2, slot.x + 12 + logoCall.width / 2, `${option.id} logo should sit in a compact plate`);
        closeTo(logoCall.y + logoCall.height / 2, slot.y + slot.height / 2, `${option.id} logo should be vertically centered`);
        const plate = trace.calls.roundRect.find(call => Math.abs(call.x - slot.x) < .001 && Math.abs(call.y - slot.y) < .001);
        assert.ok(plate);
        closeTo(plate.width, logoCall.width + 24, 'plate should hug the logo with 12px padding');
        const plain = createTraceCanvas();
        const content = contentFor(option.id, logoCase.source);
        content.brand.logoBackground = false;
        await renderMarketplaceAdCanvas(plain.canvas, content, { includeImages: true, useBestPhotoFit: false });
        assert.ok(!plain.calls.roundRect.some(call => Math.abs(call.x - slot.x) < .001 && Math.abs(call.y - slot.y) < .001), 'disabled background should not draw a plate');
        assert.deepEqual(plain.calls.drawImage.find(call => call.source === logoCase.source), logoCall, 'toggle should preserve logo geometry');
      }
    }
  });
});

test('a missing logo falls back to a readable two-line business identity in every template', async () => {
  const { renderMarketplaceAdCanvas } = await loadRenderer();

  await withFakeImages(IMAGE_DIMENSIONS, async () => {
    for (const option of TEMPLATE_OPTIONS) {
      const trace = createTraceCanvas();
      await renderMarketplaceAdCanvas(trace.canvas, contentFor(option.id, ''), {
        includeImages: true,
        useBestPhotoFit: false,
      });
      const { dealer } = dealerLayout(contentFor(option.id).brand);
      const companyCalls = trace.calls.fillText.filter(call => call.fontWeight === 900 && call.y >= dealer.y && call.y <= dealer.y + dealer.height);
      assert.ok(companyCalls.length >= 1, `${option.id} should draw the business-name fallback`);
      assert.ok(companyCalls.length <= 2, `${option.id} business-name fallback should stay within two lines`);
      assert.ok(companyCalls.every((call) => call.fontSize >= 20), `${option.id} business-name fallback should remain readable`);
      assert.ok(!trace.calls.drawImage.some((call) => call.source.includes('logo')), `${option.id} should not reserve a broken image draw`);
    }
  });
});

test('mid-tone custom colours choose the higher-contrast text colour', async () => {
  const { renderMarketplaceAdCanvas } = await loadRenderer();

  await withFakeImages(IMAGE_DIMENSIONS, async () => {
    const trace = createTraceCanvas();
    const content = contentFor('showcase', '');
    content.brand.primaryColor = '#22b24b';
    content.brand.accentColor = '#22b24b';
    await renderMarketplaceAdCanvas(trace.canvas, content, {
      includeImages: true,
      useBestPhotoFit: false,
    });

    const titleCalls = trace.calls.fillText.filter((call) => call.fontWeight === 860);
    const priceCalls = trace.calls.fillText.filter((call) => call.fontWeight === 950);
    assert.ok(titleCalls.length > 0);
    assert.ok(priceCalls.length > 0);
    assert.ok(titleCalls.every((call) => call.fillStyle === '#10251f'));
    assert.ok(priceCalls.every((call) => call.fillStyle === '#10251f'));
  });
});


test('JPEG rendering refuses missing equipment photos instead of silently substituting placeholders', async () => {
  const { renderMarketplaceAdCanvas } = await loadRenderer();
  await withFakeImages({}, async () => {
    for (const design of ['saved-brand', 'aim4price-marketplace']) {
      const content = { ...contentFor('showcase'), design };
      await assert.rejects(renderMarketplaceAdCanvas(createTraceCanvas().canvas, content, { requireImages: true }), /photo could not be loaded/);
    }
  });
});

test('optional value strips show only rating and percentage below photos and collapse when off', async () => {
  const {renderMarketplaceAdCanvas}=await loadRenderer();
  await withFakeImages(IMAGE_DIMENSIONS,async()=>{
    for (const template of TEMPLATE_OPTIONS) {
      const content={...contentFor(template.id),askingPriceExVat:90000,aim4priceValueExVat:120000,realisticSellingPriceExVat:100000,showDealRating:true};
      const trace=createTraceCanvas();
      await renderMarketplaceAdCanvas(trace.canvas,content,{includeImages:true,useBestPhotoFit:false});
      const strip=trace.calls.fillText.find(call=>call.value==='Good value · 10% below realistic selling price');
      assert.ok(strip,template.id+' shows rating and difference');
      assert.ok(strip.y>=790,template.id+' places strip below photos');
      const hidden=createTraceCanvas();
      await renderMarketplaceAdCanvas(hidden.canvas,{...content,showDealRating:false},{includeImages:true,useBestPhotoFit:false});
      assert.equal(hidden.canvas.height,900);
      assert.equal(hidden.calls.fillText.some(call=>call.value.includes('realistic selling price')),false);
      const ideal=createTraceCanvas();
      await renderMarketplaceAdCanvas(ideal.canvas,{...content,realisticSellingPriceExVat:null},{includeImages:false,useBestPhotoFit:false});
      assert.ok(ideal.calls.fillText.some(call=>call.value==='25% below ideal selling price'));
      assert.equal(ideal.calls.fillText.some(call=>call.value.includes('Good value')),false);
    }
    const vat=createTraceCanvas();
    const included = contentFor('showcase');
    included.brand.vatLabel = 'vat-included';
    await renderMarketplaceAdCanvas(vat.canvas,{...included,askingPriceExVat:90000,realisticSellingPriceExVat:100000,showDealRating:true},{includeImages:false,useBestPhotoFit:false});
    assert.ok(vat.calls.fillText.some(call => call.value === 'R 103 500'));
    assert.ok(vat.calls.fillText.some(call=>call.value==='Good value · 10% below realistic selling price'),'VAT display does not affect comparison');
  });
});


test('canvas export uses same-origin image bytes without changing unrelated image sources', async () => {
  const { marketplaceAdImageSource } = await loadRenderer();
  const origin = 'https://www.aim4price.com';
  assert.equal(marketplaceAdImageSource('/api/asset-register/uploads/bkt-photo', origin), origin + '/api/asset-register/uploads/bkt-photo?share=1');
  assert.equal(marketplaceAdImageSource(origin + '/api/asset-register/uploads/bkt-photo?size=large&share=0', origin), origin + '/api/asset-register/uploads/bkt-photo?size=large&share=1');
  for (const source of ['https://other.test/api/asset-register/uploads/photo', '/brand/logo.png', 'blob:https://www.aim4price.com/photo', 'data:image/png;base64,abc']) {
    assert.equal(marketplaceAdImageSource(source, origin), source);
  }
});

test('all eight designs reserve a single bottom credit, keep the VAT basis and fit their data areas', async () => {
  const { renderMarketplaceAdCanvas } = await loadRenderer();
  await withFakeImages(IMAGE_DIMENSIONS, async () => {
    for (const { id } of TEMPLATE_OPTIONS) {
      const content = contentFor(id);
      content.title = '2023 Toyota Hilux';
      content.year = '2023';
      content.usage = '1 hours';
      content.brand.vatLabel = 'vat-included';
      content.location = 'George, Western Cape';
      const { canvas, calls } = createTraceCanvas();
      await renderMarketplaceAdCanvas(canvas, content);
      assert.equal(canvas.width, 1600);
      assert.equal(canvas.height, 900);
      assert.ok(calls.fillText.some(call => call.value === 'R 14 197 530'), id);
      assert.ok(calls.fillText.some(call => call.value === 'VAT included'), id);
      assert.ok(calls.fillText.some(call => call.value.startsWith('1 hour ·')), id);
      assert.ok(!calls.fillText.some(call => call.value.startsWith('2023 ·')), id);
      assert.ok(calls.fillText.some(call => call.value === content.location), id);
      const layout = dealerLayout(content.brand);
      const zones = [...layout.photos, layout.dealer, layout.heading, layout.price, layout.contact];
      zones.forEach((a, i) => {
        assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.width <= 1600 && a.y + a.height <= 846, id);
        for (const b of zones.slice(i + 1)) {
          assert.ok(a.x + a.width <= b.x || b.x + b.width <= a.x ||
            a.y + a.height <= b.y || b.y + b.height <= a.y, id + ' has overlapping content');
        }
      });
    }
  });
});

test('preview and saved listings agree on every VAT basis and language, including custom price fields', async () => {
  const { marketplaceListingToAdContent, renderMarketplaceAdCanvas } = await loadRenderer();
  const { advertPrice } = loadTs('lib/ad-price.ts');
  const { customElementText } = loadTs('lib/ad-custom-renderer.ts');
  for (const { id } of TEMPLATE_OPTIONS) {
    for (const [vatLabel, amount, en, af] of [
      ['plus-vat', 'R 500 000', '+ VAT', '+ BTW'],
      ['vat-included', 'R 575 000', 'VAT included', 'BTW ingesluit'],
      ['no-vat', 'R 500 000', 'No VAT', 'Geen BTW'],
    ]) {
      for (const [language, label] of [['en', en], ['af', af]]) {
        const preview = contentFor(id, '');
        Object.assign(preview.brand, { vatLabel, language });
        preview.askingPriceExVat = 500000;
        const saved = marketplaceListingToAdContent({ ...preview, adBrand: preview.brand });
        for (const content of [preview, saved]) {
          const { canvas, calls } = createTraceCanvas();
          await renderMarketplaceAdCanvas(canvas, content, { includeImages: false, useBestPhotoFit: false });
          const find = value => calls.fillText.find(call => call.value === value);
          const price = find(amount);
          const vat = find(label);
          const heading = find(language === 'af' ? 'Vraprys' : 'Asking price');
          const area = dealerLayout(content.brand).price;
          assert.ok(price && heading && vat, [id, language, vatLabel].join(' '));
          assert.equal(heading.x, price.x);
          assert.equal(heading.y, vat.y);
          assert.ok(heading.x + heading.measuredWidth < vat.x);
          assert.ok(vat.x + vat.measuredWidth <= area.x + area.width);
          assert.ok(vat.y < price.y && vat.fontSize >= 24);
          assert.ok(price.measuredWidth <= area.width);
          assert.equal(content.askingPriceExVat, 500000);
          assert.equal(advertPrice(content.askingPriceExVat, content.brand).text, amount + ' ' + label);
          assert.equal(customElementText({ field: 'price' }, content), amount + ' ' + label);
        }
      }
    }
  }
});

test('dealer contacts stay complete and long bakkie names wrap within each layout', async () => {
  const { renderMarketplaceAdCanvas } = await loadRenderer();
  for (const { id } of TEMPLATE_OPTIONS) {
    const content = contentFor(id, '');
    content.title = 'Toyota Hilux 2.8 GD-6 Legend Double Cab 4×4 Automatic with Factory Towbar';
    content.sellerName = 'Alex Botha';
    content.sellerPhone = '+27820001234';
    content.brand.email = 'sales@capewesterncommercial.co.za';
    content.brand.website = 'https://www.capewestern.co.za/';
    const { canvas, calls } = createTraceCanvas();
    await renderMarketplaceAdCanvas(canvas, content, { includeImages: false, useBestPhotoFit: false });
    const title = calls.fillText.filter(line => line.fontWeight === 860);
    assert.equal(title.map(line => line.value).join(' '), content.title);
    assert.ok(title.some(line => line.value.includes('Double Cab')), id);
    const { contact } = dealerLayout(content.brand);
    const rows = [content.sellerName, '+27 82 000 1234', content.brand.email, 'www.capewestern.co.za']
      .map(value => calls.fillText.find(call => call.value === value));
    assert.ok(rows.every(Boolean), id);
    assert.ok(rows[1].fontSize >= 42, id);
    assert.ok(rows[2].fontSize >= 21, id);
    for (const line of rows) {
      const left = line.textAlign === 'right' ? line.x - line.measuredWidth : line.x;
      assert.ok(left >= contact.x && left + line.measuredWidth <= contact.x + contact.width, id);
      assert.ok(line.y - line.fontSize / 2 >= contact.y && line.y + line.fontSize / 2 <= contact.y + contact.height, id);
    }
  }
});

test('very long model codes never spill into the photo or the facts row', async () => {
  const { renderMarketplaceAdCanvas } = await loadRenderer();
  for (const { id } of TEMPLATE_OPTIONS) {
    const content = contentFor(id, '');
    content.title = 'X123456789'.repeat(16);
    const { canvas, calls } = createTraceCanvas();
    await renderMarketplaceAdCanvas(canvas, content, { includeImages: false, useBestPhotoFit: false });
    const { heading } = dealerLayout(content.brand);
    const lines = calls.fillText.filter(line => line.fontWeight === 860);
    assert.ok(lines.length > 1 && lines.every(line => line.measuredWidth <= heading.width), id);
    const visible = lines.map(line => line.value).join('');
    assert.ok(visible === content.title || (visible.endsWith('…') && content.title.startsWith(visible.slice(0, -1))), id);
    assert.ok(lines.at(-1).y < heading.y + heading.height - 46, id);
  }
});

test('standard adverts use just the supplied photos and show each buyer detail once', async () => {
  const { renderMarketplaceAdCanvas, marketplaceListingToAdContent } = await loadRenderer();
  const photos = ['fake://photo-1', 'fake://photo-2', 'fake://photo-3', 'fake://photo-4'];
  await withFakeImages(IMAGE_DIMENSIONS, async () => {
    for (let count = 0; count <= 4; count++) {
      const content = marketplaceListingToAdContent({
        title: 'Toyota Hilux 2.8 GD-6 Legend Double Cab 4×4 Automatic with Factory Towbar',
        imageUrls: photos.slice(0, count), yearModel: 2023, hours: 48500, usageUnit: 'km',
        conditionLabel: 'Good', sellerName: 'Alex Botha', sellerPhone: '0820000000',
        area: 'George, Western Cape', province: 'Western Cape', askingPriceExVat: 685000,
        sellerEmail: 'alex@example.com', aim4priceValueExVat: 700000,
      });
      const { canvas, calls } = createTraceCanvas();
      await renderMarketplaceAdCanvas(canvas, content, { requireImages: true });
      const visible = [...new Map(calls.drawImage.map(call => [call.source, call])).values()];
      assert.deepEqual(visible.map(call => call.source), photos.slice(0, count));
      for (const image of visible) {
        assert.ok(image.x >= 0 && image.y >= 0 && image.x + image.width <= 1600 && image.y + image.height <= 900);
        for (const other of visible) {
          if (image === other) continue;
          assert.ok(image.x + image.width <= other.x || other.x + other.width <= image.x ||
            image.y + image.height <= other.y || other.y + other.height <= image.y);
        }
      }
      if (count === 1) assert.ok(visible[0].width >= 980 && visible[0].height >= 660);
      if (count === 2) assert.ok(visible[1].x > visible[0].x && visible[1].y === visible[0].y);
      if (count >= 3) assert.ok(visible.slice(1).every(image => image.y > visible[0].y));
      const text = calls.fillText.map(call => call.value.replace(/\s/g, ' '));
      assert.ok(!text.some(value => /Main photo|Photo [2-4]|not set|N\/A/i.test(value)));
      for (const value of ['Alex Botha', '082 000 0000', 'alex@example.com', '2023 · 48 500 km · Good',
        'George, Western Cape', 'R 685 000', '+ VAT', '2% below ideal selling price', 'Powered by atASSET']) {
        assert.equal(text.filter(t => t === value).length, 1, count + ' photos, ' + value);
      }
      const title = calls.fillText.filter(call => call.fontWeight === 860);
      assert.equal(title.map(line => line.value).join(' '), content.title);
      assert.ok(title.some(line => line.value.includes('Double Cab')));
      assert.ok(calls.fillText.find(call => call.value === '082 000 0000').fontSize >= 48);
      for (const line of calls.fillText) {
        const left = line.textAlign === 'right' ? line.x - line.measuredWidth : line.x;
        assert.ok(left >= 0 && left + line.measuredWidth <= 1600 && line.y >= 0 && line.y < 900, line.value);
      }
    }
  });
});

test('standard previews collapse missing photos and omit placeholder text and hidden valuations', async () => {
  const { renderMarketplaceAdCanvas, marketplaceListingToAdContent } = await loadRenderer();
  await withFakeImages(IMAGE_DIMENSIONS, async () => {
    const content = marketplaceListingToAdContent({
      title: 'Tractor', imageUrls: ['/brand/Tractor.png?t=2', 'fake://missing', 'fake://photo-1'],
      sellerName: 'Marketplace seller', sellerPhone: '+27 00 000 0000', area: 'Undisclosed',
      askingPriceExVat: 420000, realisticSellingPriceExVat: 460000, showDealRating: false,
    });
    const { canvas, calls } = createTraceCanvas();
    await renderMarketplaceAdCanvas(canvas, content);
    const photo = calls.drawImage.at(-1);
    assert.equal(photo.source, 'fake://photo-1');
    assert.ok(photo.width >= 980 && photo.height >= 660);
    const text = calls.fillText.map(call => call.value).join(' ');
    assert.doesNotMatch(text, /seller|Undisclosed|selling price|000 0000|N\/A|not set|Main photo|Photo \d/i);
    assert.match(text, /R 420 000/);
    await assert.rejects(renderMarketplaceAdCanvas(canvas, content, { requireImages: true }), /photo could not be loaded/);
  });
});

test('standard artwork ignores custom branding but keeps the VAT basis, language and available contacts', async () => {
  const { renderMarketplaceAdCanvas, marketplaceListingToAdContent } = await loadRenderer();
  await withFakeImages(IMAGE_DIMENSIONS, async () => {
    const custom = contentFor('minimal');
    const content = marketplaceListingToAdContent({
      ...custom, title: '2021 Landini Super 110', yearModel: 2021, hours: 1500, usageUnit: 'hours',
      conditionLabel: 'Good', askingPriceExVat: 500000, realisticSellingPriceExVat: 625000, showDealRating: true,
      adBrand: { ...custom.brand, primaryColor: '#d8123d', vatLabel: 'vat-included', language: 'af',
        businessName: 'Noordhoek Boerdery', contactName: 'Alex Botha', email: 'alex@example.com',
        website: 'https://www.example.com', customDesign: { size: 'portrait' } },
    }, { design: 'aim4price-marketplace' });
    const { canvas, calls } = createTraceCanvas();
    await renderMarketplaceAdCanvas(canvas, content);
    const text = calls.fillText.map(call => call.value.replace(/\s/g, ' '));
    assert.equal(canvas.width, 1600);
    assert.equal(canvas.height, 900);
    assert.ok(!calls.drawImage.some(draw => draw.source.includes('logo')));
    assert.ok(!calls.fillRect.some(rect => rect.fillStyle === '#d8123d'));
    assert.ok(text.includes('1 500 uur · Goed'));
    assert.ok(text.includes('R 575 000') && text.includes('BTW ingesluit'));
    assert.ok(text.some(value => value.includes('20% onder die realistiese verkoopprys')));
    assert.equal(text.join(' ').match(/2021/g)?.length, 1);
    const contacts = ['Noordhoek Boerdery', 'Alex Botha', '082 123 4567', 'alex@example.com', 'www.example.com', 'Powered by atASSET']
      .map(value => calls.fillText.find(call => call.value === value));
    assert.ok(contacts.every(Boolean));
    for (let i = 1; i < contacts.length; i++) {
      const previous = contacts[i - 1];
      assert.ok(previous.y + previous.fontSize / 2 < contacts[i].y - contacts[i].fontSize / 2);
    }
  });
});

test('portrait, panoramic and mixed owner photos use their available space in upload order', async () => {
  const { renderMarketplaceAdCanvas, marketplaceListingToAdContent } = await loadRenderer();
  const portrait = 'fake://photo-3', wide = 'fake://panorama';
  const dimensions = { ...IMAGE_DIMENSIONS, [wide]: { width: 2700, height: 900 } };
  await withFakeImages(dimensions, async () => {
    async function frames(imageUrls) {
      const { canvas, calls } = createTraceCanvas();
      const content = marketplaceListingToAdContent({ title: 'Excavator', imageUrls, sellerPhone: '0820000000' });
      await renderMarketplaceAdCanvas(canvas, content, { requireImages: true });
      const photos = [...new Map(calls.drawImage.map(call => [call.source, call])).values()];
      assert.deepEqual(photos.map(photo => photo.source), imageUrls);
      return photos;
    }
    const [tall] = await frames([portrait]);
    assert.equal(tall.height, 900);
    assert.equal(tall.width, 675);
    const [panorama] = await frames([wide]);
    assert.equal(panorama.width, 1600);
    const [lead, detailA, detailB, detailC] = await frames([portrait, 'fake://photo-1', 'fake://photo-2', 'fake://photo-4']);
    assert.equal(lead.height, 900);
    assert.ok(lead.x + lead.width < detailA.x);
    assert.ok(detailA.y + detailA.height < detailB.y && detailB.y + detailB.height < detailC.y);
  });
});

test('automatic owner artwork keeps real facts, omits placeholders and preserves seller title variants', async () => {
  const { renderMarketplaceAdCanvas, marketplaceListingToAdContent } = await loadRenderer();
  async function textFor(listing) {
    const { canvas, calls } = createTraceCanvas();
    const content = marketplaceListingToAdContent({ sellerPhone: '*** 1234', sellerName: 'atASSET seller',
      area: 'Undisclosed', province: 'South Africa', askingPriceExVat: 685000, ...listing });
    await renderMarketplaceAdCanvas(canvas, content, { includeImages: false });
    return calls.fillText.map(call => call.value).join(' ').replace(/\s+/g, ' ');
  }
  const land = await textFor({ title: 'Apple orchard', detailFacts: [{ key: 'size', value: '210 ha' }] });
  assert.match(land, /Apple orchard 210 ha/);
  assert.doesNotMatch(land, /hours|Undisclosed|South Africa|seller|1234|N\/A|not set/);
  const car = await textFor({ title: 'Toyota Hilux · 2.8 GD-6 · 2023 · 48 500 km · Good',
    yearModel: 2023, hours: 48500, usageUnit: 'km', conditionLabel: 'Good' });
  assert.match(car, /Toyota Hilux 2.8 GD-6 2023 · 48 500 km · Good/);
  for (const fact of ['2023', '48 500 km', 'Good']) assert.equal(car.split(fact).length, 2);
  const stock = await textFor({ title: 'Orchard bins', hours: 440, usageUnit: 'none', familyLabel: 'Stock' });
  assert.doesNotMatch(stock, /440|hours/);
  assert.match(stock, /Orchard bins Stock/);
});

test('manual owner layout and VAT choices survive publication, showroom downloads and file sharing', async () => {
  const { marketplaceListingToAdContent } = await loadRenderer();
  const { normalizeAdvertPublication } = loadTs('lib/advert-publication.ts');
  const { normalizeAdBrandSnapshot } = loadTs('lib/ad-studio.ts');
  for (const ownerLayout of ['automatic', 'selected']) {
    for (const vatLabel of ['no-vat', 'plus-vat', 'vat-included']) {
      const publication = normalizeAdvertPublication({
        id: 'd81704ea-f99f-49b6-8fe2-3462b4a91388',
        details: { title: 'Hilux', askingPrice: '685000', condition: 'good', usageUnit: 'km',
          contactName: 'Alex Botha', phone: '0820000000', email: 'alex@example.com', vatLabel },
        brand: { ownerLayout, templateId: 'classic' }, photos: ['/api/asset-register/uploads/test-photo'],
      });
      const adBrand = normalizeAdBrandSnapshot(JSON.parse(JSON.stringify(publication.brand)));
      const listing = { title: 'Hilux', adBrand, sellerCompany: 'Unselected profile name', imageUrls: publication.photos };
      for (const design of [undefined, 'aim4price-marketplace', 'saved-brand']) {
        const content = marketplaceListingToAdContent(listing, { design });
        assert.equal(content.design, ownerLayout === 'automatic' ? 'aim4price-marketplace' : 'saved-brand');
        assert.equal(content.brand.templateId, ownerLayout === 'automatic' ? 'showcase' : 'classic');
        assert.equal(content.brand.vatLabel, vatLabel);
        assert.equal(content.sellerCompany, '');
        assert.equal(content.sellerPhone, '0820000000');
      }
      const masked = normalizeAdBrandSnapshot(adBrand, { exposeContact: false });
      const publicView = marketplaceListingToAdContent({ ...listing, adBrand: masked });
      assert.equal(publicView.sellerPhone, '');
      assert.equal(publicView.brand.email, '');
      assert.equal(publicView.sellerName, '');
    }
  }
});

test('long owner titles, large amounts and the optional comparison fit across photo counts', async () => {
  const { renderMarketplaceAdCanvas, marketplaceListingToAdContent } = await loadRenderer();
  await withFakeImages(IMAGE_DIMENSIONS, async () => {
    for (let count = 0; count <= 4; count++) {
      const { canvas, calls } = createTraceCanvas();
      const title = 'X2026'.repeat(32);
      const content = marketplaceListingToAdContent({
        title, yearModel: 2023, askingPriceExVat: 999999999999, realisticSellingPriceExVat: 1000000000000,
        sellerName: 'Alex Botha', sellerPhone: '0820000000', sellerEmail: 'alex@example.com',
        imageUrls: Array.from({ length: count }, (_, i) => 'fake://photo-' + (i + 1)),
      });
      await renderMarketplaceAdCanvas(canvas, content, { requireImages: true });
      const displayed = calls.fillText.filter(line => line.fontWeight === 860);
      assert.equal(displayed.map(line => line.value).join(''), title);
      const number = calls.fillText.find(line => line.value === 'R 999 999 999 999');
      const basis = calls.fillText.find(line => line.value === 'At realistic selling price');
      const credit = calls.fillText.find(line => line.value === 'Powered by atASSET');
      assert.ok(number && basis && credit && number.y < basis.y && basis.y < credit.y);
      assert.ok(basis.fontSize >= 20);
      assert.equal(calls.fillText.filter(line => line.value === 'Powered by atASSET').length, 1);
    }
  });
});
