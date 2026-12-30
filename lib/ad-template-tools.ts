import { createAdCustomDesign, createAdDesignElement, type AdDesignField } from './ad-custom-design';
import type { AdBrandSnapshot } from './ad-studio';
import { contrast, dealerLayout, type Rect } from './ad-layout';

type RGB = [number, number, number];
const hex = (rgb: RGB) => '#' + rgb.map(n => Math.round(n).toString(16).padStart(2, '0')).join('');
const mix = (rgb: RGB, target: number, amount: number) =>
  hex(rgb.map(n => n + (target - n) * amount) as RGB);

// Quantise the small sample so antialiased edges don't dominate the palette.
export function logoPalette(pixels: Uint8ClampedArray) {
  const bins = new Map<number, { rgb: RGB; count: number }>();
  for (let i = 0; i < pixels.length; i += 4) {
    const [r, g, b, a] = pixels.subarray(i, i + 4);
    if (a < 160 || Math.min(r, g, b) > 238) continue;
    const key = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5);
    const bin = bins.get(key) ?? { rgb: [0, 0, 0] as RGB, count: 0 };
    bin.count++;
    bin.rgb[0] += r;
    bin.rgb[1] += g;
    bin.rgb[2] += b;
    bins.set(key, bin);
  }
  const colours = [...bins.values()].sort((a, b) => b.count - a.count)
    .filter((bin, _, list) => bin.count >= list[0].count * .025)
    .map(bin => bin.rgb.map(n => n / bin.count) as RGB);
  if (!colours.length) return null;
  const primary = colours.find(rgb => Math.max(...rgb) - Math.min(...rgb) > 35) ?? colours[0];
  const accent = colours.find(rgb => Math.hypot(...rgb.map((n, i) => n - primary[i])) > 105);
  return {
    primaryColor: hex(primary),
    secondaryColor: mix(primary, Math.max(...primary) < 60 ? 255 : 0, .38),
    accentColor: accent ? hex(accent) : mix(primary, 255, .55),
  };
}

// Keep starters bound to the seller and their asset. The sample bakkie never
// becomes a saved image, price or contact field.
export function editableLayout(brand: AdBrandSnapshot) {
  const design = createAdCustomDesign();
  const { photos, background, panels, dealer, heading, price, contact, footer } = dealerLayout(brand);
  design.background = background;
  const rect = (box: Rect, color: string) =>
    design.elements.push({ ...createAdDesignElement('rectangle'), text: '', ...box, color });
  const field = (key: AdDesignField, x: number, y: number, width: number, height: number, fontSize: number, color: string) =>
    design.elements.push({ ...createAdDesignElement('text', key), x, y, width, height, fontSize, color, font: 'Montserrat' });

  photos.forEach((box, photoIndex) =>
    design.elements.push({ ...createAdDesignElement('photo'), text: '', ...box, photoIndex }));
  // Very fine decorative rules fall below the editor's minimum shape size.
  for (const panel of panels) {
    if (panel.width >= 24 && panel.height >= 24) rect(panel, panel.color);
  }
  rect({ x: 0, y: 846, width: 1600, height: 54 }, footer);
  if (brand.logoUrl) {
    const slot = { x: dealer.x, y: dealer.y, width: 96, height: 96 };
    if (brand.logoBackground !== false) rect(slot, '#ffffff');
    design.elements.push({ ...createAdDesignElement('logo'), text: '', ...slot });
  }
  const inset = brand.logoUrl ? 112 : 0;
  field('business', dealer.x + inset, dealer.y + 16, dealer.width - inset, dealer.height - 16, dealer.size, dealer.ink);
  field('title', heading.x, heading.y, heading.width, heading.height - 50, heading.size, heading.ink);
  const metaY = heading.y + heading.height - 46;
  field('year', heading.x, metaY, 90, 46, 24, heading.ink);
  field('usage', heading.x + 90, metaY, heading.width - 238, 46, 24, heading.ink);
  field('condition', heading.x + heading.width - 148, metaY, 148, 46, 24, heading.ink);
  field('price', price.x, price.y + 20, price.width, price.height - 20, price.size * .8, price.ink);
  const stacked = contact.width < 600;
  const detailHeight = stacked && contact.height >= 160 ? 36 : 30;
  const primaryHeight = contact.height - 2 * detailHeight;
  const nameHeight = stacked ? Math.round(primaryHeight * .4) : primaryHeight;
  const nameWidth = stacked ? contact.width : Math.round(contact.width * .48);
  field('contact', contact.x, contact.y, nameWidth, nameHeight, 30, contact.ink);
  field('phone', contact.x + (stacked ? 0 : nameWidth), contact.y + (stacked ? nameHeight : 0),
    stacked ? contact.width : contact.width - nameWidth, stacked ? primaryHeight - nameHeight : primaryHeight,
    contact.size, contact.ink);
  field('email', contact.x, contact.y + primaryHeight, contact.width, detailHeight, 24, contact.ink);
  field('website', contact.x, contact.y + primaryHeight + detailHeight, contact.width, detailHeight, 24, contact.ink);
  design.elements.push({
    ...createAdDesignElement('text'), text: 'Powered by atASSET', x: 1250, y: 858, width: 316, height: 34,
    font: 'Montserrat', fontSize: 18, align: 'right', color: contrast(footer),
  });
  return design;
}
