import type { AdBrandSnapshot } from './ad-studio';

export type Rect = { x: number; y: number; width: number; height: number };
type Panel = Rect & { color: string };
type TextArea = Rect & { ink: string; size: number };

export type DealerLayout = {
  background: string;
  panels: Panel[];
  photos: Rect[];
  dealer: TextArea;
  heading: TextArea;
  price: TextArea;
  contact: TextArea;
  footer: string;
};

function luminance(hexColor: string): number {
  const value = hexColor.replace('#', '');
  const channels = [0, 2, 4].map((offset) => {
    const channel = Number.parseInt(value.slice(offset, offset + 2), 16) / 255;
    return channel <= .03928 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
  });
  return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
}

function contrastRatio(first: string, second: string): number {
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
}

export function contrast(background: string): string {
  const dark = '#10251f';
  const light = '#ffffff';
  const ink = contrastRatio(light, background) >= contrastRatio(dark, background) ? light : dark;
  return contrastRatio(ink, background) >= 4.5 ? ink : '#000000';
}

const box = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });
const panel = (x: number, y: number, w: number, h: number, color: string): Panel => ({ ...box(x, y, w, h), color });
const text = (x: number, y: number, w: number, h: number, ink: string, size: number): TextArea =>
  ({ ...box(x, y, w, h), ink, size });

// Both the artwork and new editable starters use this 1600 × 900 coordinate system.
// Reserve the last 54 px for the optional comparison and the single platform credit.
export function dealerLayout(brand: AdBrandSnapshot): DealerLayout {
  const { primaryColor: primary, secondaryColor: secondary, accentColor: accent } = brand;
  const white = '#ffffff';
  const onPrimary = contrast(primary);
  const onSecondary = contrast(secondary);
  const onAccent = contrast(accent);
  const ink = contrastRatio(secondary, white) >= 4.5 ? secondary : '#10251f';
  const brandInk = contrastRatio(primary, white) >= 4.5 ? primary : ink;
  const highlight = contrastRatio(accent, primary) >= 4.5 ? accent : onPrimary;

  switch (brand.templateId) {
    case 'showcase':
      return {
        background: primary, footer: secondary,
        panels: [panel(1052, 167, 92, 8, accent), panel(1000, 640, 600, 206, secondary)],
        photos: [box(0, 0, 1000, 614), ...[0, 336, 672].map(x => box(x, 622, 328, 224))],
        dealer: text(1052, 34, 496, 102, onPrimary, 34),
        heading: text(1052, 202, 496, 210, onPrimary, 54),
        price: text(1052, 437, 496, 160, highlight, 76),
        contact: text(1052, 658, 496, 170, onSecondary, 50),
      };
    case 'price-focus':
      return {
        background: primary, footer: secondary,
        panels: [panel(0, 642, 980, 204, accent), panel(980, 642, 620, 204, secondary),
          panel(1036, 193, 108, 8, accent)],
        photos: [box(0, 0, 980, 642)],
        dealer: text(1036, 44, 508, 106, onPrimary, 36),
        heading: text(1036, 250, 508, 320, onPrimary, 66),
        price: text(48, 660, 884, 168, onAccent, 114),
        contact: text(1036, 659, 508, 170, onSecondary, 50),
      };
    case 'photo-first':
      return {
        background: secondary, footer: secondary,
        panels: [panel(0, 0, 1600, 128, primary), panel(0, 686, 1600, 160, secondary),
          panel(1050, 686, 550, 160, accent)],
        photos: [box(0, 128, 1600, 558)],
        dealer: text(44, 12, 690, 104, onPrimary, 39),
        heading: text(44, 692, 962, 148, onSecondary, 52),
        price: text(1084, 696, 482, 140, onAccent, 68),
        contact: text(778, 8, 778, 112, onPrimary, 46),
      };
    case 'classic':
      return {
        background: white, footer: primary,
        panels: [panel(0, 0, 1600, 150, primary), panel(0, 150, 1600, 8, accent),
          panel(1020, 561, 532, 208, primary)],
        photos: [box(40, 198, 936, 608)],
        dealer: text(48, 22, 690, 106, onPrimary, 42),
        heading: text(1020, 227, 532, 274, ink, 59),
        price: text(1052, 591, 468, 148, onPrimary, 72),
        contact: text(782, 16, 770, 118, onPrimary, 46),
      };
    case 'minimal':
      return {
        background: white, footer: white,
        panels: [panel(52, 176, 82, 7, accent)],
        photos: [box(610, 74, 948, 698)],
        dealer: text(52, 42, 508, 104, brandInk, 34),
        heading: text(52, 222, 508, 218, ink, 54),
        price: text(52, 464, 508, 142, brandInk, 69),
        contact: text(52, 634, 508, 172, ink, 50),
      };
    case 'duo-split':
      return {
        background: white, footer: secondary,
        panels: [panel(0, 666, 1600, 180, primary), panel(1040, 666, 560, 180, accent)],
        photos: [box(0, 140, 796, 526), box(804, 140, 796, 526)],
        dealer: text(44, 18, 690, 104, brandInk, 40),
        heading: text(44, 680, 952, 152, onPrimary, 52),
        price: text(1080, 684, 480, 144, onAccent, 70),
        contact: text(778, 12, 778, 116, ink, 46),
      };
    case 'gallery-three':
      return {
        background: secondary, footer: white,
        panels: [panel(0, 592, 1600, 254, white), panel(0, 592, 518, 254, primary),
          panel(1090, 642, 6, 154, accent)],
        photos: [box(0, 0, 1090, 584), box(1098, 0, 502, 288), box(1098, 296, 502, 288)],
        dealer: text(36, 596, 446, 96, onPrimary, 34),
        heading: text(558, 610, 494, 218, ink, 46),
        price: text(1136, 640, 428, 158, brandInk, 66),
        contact: text(36, 694, 446, 144, onPrimary, 44),
      };
    case 'catalogue-grid':
      return {
        background: white, footer: secondary,
        panels: [panel(0, 0, 514, 846, secondary), panel(0, 401, 514, 206, primary),
          panel(0, 401, 10, 206, accent)],
        photos: [box(538, 62, 515, 355), box(1061, 62, 515, 355), box(538, 425, 515, 355), box(1061, 425, 515, 355)],
        dealer: text(38, 26, 438, 98, onSecondary, 32),
        heading: text(38, 150, 438, 222, onSecondary, 48),
        price: text(38, 429, 438, 150, highlight, 68),
        contact: text(38, 638, 438, 178, onSecondary, 48),
      };
  }
}
