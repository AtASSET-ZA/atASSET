import { createAdCustomDesign, createAdDesignElement, type AdDesignField } from './ad-custom-design';
import type { AdBrandSnapshot } from './ad-studio';
import { contrast, photoRects } from './marketplace-ad-renderer';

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

// Reuse the renderer's photo geometry. Only editable slots and field bindings
// are stored, never the preview vehicle, sample price or seller details.
export function editableLayout(brand: AdBrandSnapshot) {
  const design = createAdCustomDesign();
  const { templateId: id, primaryColor, accentColor } = brand;
  const minimal = id === 'minimal';
  const full = id === 'photo-first';
  const light = minimal || id === 'classic' || id === 'catalogue-grid';
  const panel = light ? '#ffffff' : primaryColor;
  const ink = contrast(panel);
  const x = minimal ? 28 : 994;
  const width = minimal ? 652 : 578;
  const rect = (x: number, y: number, width: number, height: number, color: string) =>
    design.elements.push({ ...createAdDesignElement('rectangle'), text: '', x, y, width, height, color });
  const field = (key: AdDesignField, x: number, y: number, width: number, height: number, fontSize: number, color = ink) =>
    design.elements.push({ ...createAdDesignElement('text', key), x, y, width, height, fontSize, color, font: 'Montserrat' });
  const area = full ? { x: 0, y: 0, width: 1600, height: 900 }
    : { x: minimal ? 704 : 28, y: 28, width: minimal ? 868 : 950, height: 844 };
  photoRects(id, area).forEach((box, photoIndex) =>
    design.elements.push({ ...createAdDesignElement('photo'), text: '', ...box, photoIndex }));
  design.background = id === 'classic' ? primaryColor : '#f2f6f3';
  if (full) {
    rect(28, 28, 820, 132, panel);
    rect(28, 642, 930, 230, panel);
  } else {
    rect(x, 28, width, 844, panel);
  }
  const left = full ? 50 : x + 26;
  const inner = full ? 880 : width - 52;
  const inset = brand.logoUrl ? 118 : 0;
  if (brand.logoUrl) {
    if (brand.logoBackground !== false) rect(left, 44, 100, 100, '#ffffff');
    design.elements.push({ ...createAdDesignElement('logo'), text: '', x: left, y: 44, width: 100, height: 100 });
  }
  field('business', left + inset, 52, (full ? 770 : inner) - inset, 92, 36);
  const priceY = full ? 732 : id === 'price-focus' ? 176 : 472;
  const priceX = full ? 990 : left;
  rect(priceX, priceY, full ? 582 : inner, 140, accentColor);
  field('price', priceX + 12, priceY + 30, (full ? 582 : inner) - 24, 90, 48, contrast(accentColor));
  const titleY = full ? 658 : id === 'price-focus' ? 344 : 180;
  field('title', left, titleY, inner, full ? 70 : 145, 46);
  const metaY = titleY + (full ? 76 : 160);
  field('year', left, metaY, 100, 50, 28);
  field('usage', left + 110, metaY, inner - 268, 50, 28);
  field('condition', left + inner - 150, metaY, 150, 50, 26);
  field('contact', left, full ? 800 : 660, full ? 455 : inner, 56, 31);
  field('phone', full ? 525 : left, full ? 800 : 720, full ? 398 : inner, 56, 31);
  if (!full) field('email', left, 783, inner, 56, 27);
  return design;
}
