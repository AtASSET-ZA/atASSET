'use client';
import { advertPrice } from './ad-price';
import { contrast, dealerLayout, type DealerLayout, type Rect } from './ad-layout';
import { renderCustomAd } from './ad-custom-renderer';
import { sellingPriceComparison } from './selling-price';

import {
  AD_TEMPLATE_OPTIONS,
  DEFAULT_AD_BRAND_COLORS,
  type AdBrandSnapshot,
  type AdTemplateId,
} from './ad-studio';
import {
  calculateMarketplaceDealRating,
  type MarketplaceDealRating,
  type MarketplaceListing,
} from './marketplace';

export const MARKETPLACE_AD_WIDTH = 1600;
export const MARKETPLACE_AD_HEIGHT = 900;

export type MarketplaceAdContent = {
  title: string;
  year: string;
  usage: string;
  condition: string;
  familyLabel: string;
  askingPriceExVat: number;
  aim4priceValueExVat?: number | null;
  realisticSellingPriceExVat?: number | null;
  sellingPriceNeedsReview?: boolean;
  dealRating?: MarketplaceDealRating | null;
  showDealRating?: boolean;
  sellerName: string;
  sellerPhone: string;
  sellerCompany: string;
  location?: string;
  imageUrls: string[];
  brand: AdBrandSnapshot;
  design?: MarketplaceAdDesign;
};

export type MarketplaceAdRatingPresentation = {
  value: MarketplaceDealRating;
  label: string;
  background: string;
  foreground: string;
};

export type MarketplaceAdDesign = 'saved-brand' | 'aim4price-marketplace';

export type MarketplaceAdJpegOptions = {
  design?: MarketplaceAdDesign;
};

const RATING_PRESENTATION: Record<MarketplaceDealRating, MarketplaceAdRatingPresentation> = {
  low: { value: 'low', label: 'Low price', background: '#f97316', foreground: '#ffffff' },
  great: { value: 'great', label: 'Good value', background: '#22b24b', foreground: '#ffffff' },
  fair: { value: 'fair', label: 'Fair value', background: '#1e9bb3', foreground: '#ffffff' },
  high: { value: 'high', label: 'Above estimate', background: '#ef4444', foreground: '#ffffff' },
  none: { value: 'none', label: 'Not assessed', background: '#69788a', foreground: '#ffffff' },
};

function clean(value: unknown): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function titleCase(value: string): string {
  return value
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1).toLowerCase()}`)
    .join(' ');
}

function naturalTitle(value: string): string {
  const preservedWords = new Set(['GD', 'D', 'XL', 'XLT', 'TDI', 'D4D', 'AI', 'ATV', 'CAT', 'GPS', 'JCB', 'MF', 'PTO', 'SUV', 'UTV']);
  return clean(value)
    .split(/(\s+|\/|-)/)
    .map((part) => {
      if (!/[A-Za-z]/.test(part) || part !== part.toUpperCase()) return part;
      if (/\d/.test(part) || preservedWords.has(part)) return part;
      return `${part.charAt(0)}${part.slice(1).toLowerCase()}`;
    })
    .join('');
}

function isRating(value: unknown): value is MarketplaceDealRating {
  return value === 'low' || value === 'great' || value === 'fair' || value === 'high' || value === 'none';
}

function isManualListing(listing: MarketplaceListing): boolean {
  return clean(listing.assetKind).toLowerCase().replace(/[\s_-]+/g, '-') === 'manual';
}

export function getMarketplaceAdRating(content: Pick<MarketplaceAdContent, 'dealRating' | 'askingPriceExVat' | 'aim4priceValueExVat' | 'realisticSellingPriceExVat' | 'sellingPriceNeedsReview'>): MarketplaceAdRatingPresentation {
  const comparison = sellingPriceComparison(content);
  const rating = calculateMarketplaceDealRating(content).rating;
  return {...RATING_PRESENTATION[rating],label:comparison?.label ?? 'Not assessed'};
}

function hasValueStrip(content: MarketplaceAdContent) {
  return content.showDealRating !== false && sellingPriceComparison(content) !== null;
}
function drawValueStrip(context: CanvasRenderingContext2D, content: MarketplaceAdContent, rect: Rect, ink?: string) {
  const comparison = sellingPriceComparison(content);
  if (!hasValueStrip(content) || !comparison) return;
  context.save();
  if (!ink) {
    fillRounded(context, rect, 14, '#edf3f0');
    strokeRounded(context, rect, 14, '#d5e1db', 1.5);
  }
  context.textAlign='left';context.textBaseline='middle';
  context.fillStyle = ink ?? '#173f31';
  const text = content.brand.language === 'af' ? afrikaansComparison(comparison)
    : comparison.basis === 'realistic' ? `${comparison.label} · ${comparison.difference}` : comparison.difference;
  setFittedFont(context, text, rect.width - 36, 750, ink ? 26 : 22, 20);
  context.fillText(fitText(context, text, rect.width - 36), rect.x + 18, rect.y + rect.height / 2);
  context.restore();
}

function listingImages(listing: MarketplaceListing): string[] {
  const values = [
    ...(Array.isArray(listing.imageUrls) ? listing.imageUrls : []),
    listing.imageSrc,
  ]
    .map(clean)
    .filter((value) => value && !value.endsWith('/brand/Tractor.png'));
  return Array.from(new Set(values));
}

function listingTitle(listing: MarketplaceListing): string {
  const raw = clean(listing.title) || `${clean(listing.brandName)} ${clean(listing.modelName)}`.trim();
  return raw.split(/\s*[·•]\s*/)[0] || 'Marketplace listing';
}

function listingYear(listing: MarketplaceListing): string {
  const year = Number(listing.yearModel);
  return Number.isFinite(year) && year > 0 ? String(Math.round(year)) : 'N/A';
}

function listingUsage(listing: MarketplaceListing): string {
  const hours = Number(listing.hours);
  if (listing.usageUnit === 'percent') {
    if (listing.lifeWorkedPercent == null) return 'Usage not set';
    const percent = Number(listing.lifeWorkedPercent);
    return Number.isFinite(percent) ? `${Math.round(percent)}% worked` : 'Usage not set';
  }
  const unit = listing.usageUnit === 'km' ? 'km' : 'hours';
  return Number.isFinite(hours) && hours > 0 ? `${Math.round(hours).toLocaleString('en-ZA')} ${unit}` : `Usage not set`;
}

export function afrikaansComparison(comparison: NonNullable<ReturnType<typeof sellingPriceComparison>>) {
  const basis = comparison.basis === 'ideal' ? 'ideale verkoopprys' : 'realistiese verkoopprys';
  const amount = Math.round(Math.abs(comparison.percent));
  const difference = amount ? `${amount}% ${comparison.percent < 0 ? 'onder' : 'bo'} die ${basis}` : `Teen die ${basis}`;
  if (comparison.basis === 'ideal') return difference;
  const label = comparison.percent < -5 ? 'Goeie waarde' : comparison.percent <= 5 ? 'Billike waarde' : 'Bo skatting';
  return `${label} · ${difference}`;
}

// Translate generated facts only. The dealer owns the title, contact details and custom copy.
const afConditions: Record<string, string> = {
  new: 'Nuut', excellent: 'Uitstekend', good: 'Goed', fair: 'Redelik', poor: 'Swak',
  average: 'Gemiddeld', 'very good': 'Baie goed', 'condition not set': '',
  used: 'Gebruik', 'needs repairs': 'Herstelwerk nodig',
};

function equipmentMeta(content: MarketplaceAdContent): string {
  const year = clean(content.year);
  const inTitle = /^\d{4}$/.test(year) && clean(content.title).split(/\W+/).includes(year);
  const values = [inTitle || year === 'N/A' ? '' : year, content.usage.replace(/^1 hours$/, '1 hour'), content.condition]
    .map(clean)
    .filter((value) => value && !/not set$/i.test(value));
  return values.join(' · ') || clean(content.familyLabel);
}

function fallbackMarketplaceBrand(listing: MarketplaceListing): AdBrandSnapshot {
  return {
    name: 'atASSET standard',
    templateId: 'showcase',
    logoUrl: '',
    primaryColor: DEFAULT_AD_BRAND_COLORS.primary,
    secondaryColor: DEFAULT_AD_BRAND_COLORS.secondary,
    accentColor: DEFAULT_AD_BRAND_COLORS.accent,
    businessName: clean(listing.sellerCompany) || clean(listing.sellerName) || 'Marketplace seller',
    contactName: clean(listing.sellerName),
    phone: clean(listing.sellerPhone),
    email: clean(listing.sellerEmail),
    website: '',
    language: 'en',
    vatLabel: 'plus-vat',
  };
}

function resolveMarketplaceBrand(
  listing: MarketplaceListing,
  design: MarketplaceAdDesign,
): AdBrandSnapshot {
  const savedBrand = listing.adBrand ?? fallbackMarketplaceBrand(listing);
  if (design !== 'aim4price-marketplace') return savedBrand;
  return {
    ...savedBrand,
    name: 'atASSET standard',
    templateId: 'showcase',
    primaryColor: DEFAULT_AD_BRAND_COLORS.primary,
    secondaryColor: DEFAULT_AD_BRAND_COLORS.secondary,
    accentColor: DEFAULT_AD_BRAND_COLORS.accent,
  };
}

export function marketplaceListingToAdContent(
  listing: MarketplaceListing,
  options: MarketplaceAdJpegOptions = {},
): MarketplaceAdContent {
  const familyLabel = clean(listing.familyLabel) || clean(listing.assetKind) || 'Equipment';
  const design = options.design ?? (listing.adBrand ? 'saved-brand' : 'aim4price-marketplace');
  const brand = resolveMarketplaceBrand(listing, design);
  const calculatedRating = calculateMarketplaceDealRating({
    askingPriceExVat: listing.askingPriceExVat,
    aim4priceValueExVat: listing.aim4priceValueExVat,
    isManualEquipment: isManualListing(listing),
  }).rating;

  return {
    title: listingTitle(listing),
    year: listing.detailFacts ? listing.detailFacts.find(fact => fact.key === 'year')?.value ?? '' : listingYear(listing),
    usage: listing.detailFacts ? listing.detailFacts.find(fact => fact.key === 'usage')?.value ?? '' : listingUsage(listing),
    condition: listing.detailFacts ? listing.conditionLabel ?? '' : titleCase(clean(listing.conditionLabel || listing.conditionKey) || 'Condition not set'),
    familyLabel: titleCase(familyLabel),
    askingPriceExVat: Number(listing.askingPriceExVat) || 0,
    aim4priceValueExVat: Number(listing.aim4priceValueExVat) || null,
    realisticSellingPriceExVat: listing.realisticSellingPriceExVat,
    sellingPriceNeedsReview: listing.sellingPriceNeedsReview,
    dealRating: isRating(listing.dealRating) ? listing.dealRating : calculatedRating,
    showDealRating: listing.showDealRating !== false,
    sellerName: clean(brand.contactName || listing.sellerName),
    sellerPhone: clean(brand.phone || listing.sellerPhone),
    sellerCompany: clean(brand.businessName || listing.sellerCompany) || 'Marketplace seller',
    location: [clean(listing.area), clean(listing.province)].filter(Boolean).join(', '),
    imageUrls: listingImages(listing),
    brand,
    design,
  };
}

export function getAdTemplatePhotoCount(templateId: AdTemplateId): number {
  return AD_TEMPLATE_OPTIONS.find((option) => option.id === templateId)?.photoCount ?? 1;
}

export function resolveAdTemplateForPhotoCount(templateId: AdTemplateId, photoCount: number): AdTemplateId {
  const available = Math.max(0, Math.floor(photoCount));
  if (available >= getAdTemplatePhotoCount(templateId)) return templateId;
  if (available >= 3) return 'gallery-three';
  if (available >= 2) return 'duo-split';
  return 'photo-first';
}

function roundedPath(context: CanvasRenderingContext2D, rect: Rect, radius: number) {
  const next = Math.min(radius, rect.width / 2, rect.height / 2);
  context.beginPath();
  context.roundRect(rect.x, rect.y, rect.width, rect.height, next);
}

function fillRounded(context: CanvasRenderingContext2D, rect: Rect, radius: number, fill: string | CanvasGradient | CanvasPattern) {
  context.save();
  roundedPath(context, rect, radius);
  context.fillStyle = fill;
  context.fill();
  context.restore();
}

function strokeRounded(context: CanvasRenderingContext2D, rect: Rect, radius: number, stroke: string, lineWidth = 2) {
  context.save();
  roundedPath(context, rect, radius);
  context.strokeStyle = stroke;
  context.lineWidth = lineWidth;
  context.stroke();
  context.restore();
}

function fitText(context: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (context.measureText(text).width <= maxWidth) return text;
  let next = text;
  while (next.length > 3 && context.measureText(`${next}…`).width > maxWidth) next = next.slice(0, -1).trim();
  return `${next}…`;
}

function setFittedFont(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  weight: number,
  maximumSize: number,
  minimumSize: number,
): number {
  let size = maximumSize;
  while (size > minimumSize) {
    context.font = `${weight} ${size}px Montserrat, Inter, Arial, sans-serif`;
    if (context.measureText(text).width <= maxWidth) break;
    size -= 1;
  }
  context.font = `${weight} ${size}px Montserrat, Inter, Arial, sans-serif`;
  return size;
}

type FittedTextOptions = {
  weight: number;
  maximumSize: number;
  minimumSize: number;
  maximumLines: number;
  lineHeightRatio?: number;
  verticalAlign?: 'top' | 'center';
};

type FittedTextResult = {
  bottom: number;
  fontSize: number;
  lines: string[];
};

// Keep model descriptions such as “Double Cab” together. Split a single long
// identifier only as a last resort, once the smallest readable size is reached.
function layoutTextLines(context: CanvasRenderingContext2D, words: string[], width: number, splitLong = false) {
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (context.measureText(candidate).width <= width) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    line = word;
    if (splitLong && context.measureText(word).width > width) {
      line = '';
      for (const character of word) {
        if (line && context.measureText(line + character).width > width) {
          lines.push(line);
          line = '';
        }
        line += character;
      }
    }
  }
  if (line) lines.push(line);
  return lines;
}

function fittedTextLayout(
  context: CanvasRenderingContext2D,
  text: string,
  rect: Rect,
  options: FittedTextOptions,
) {
  const words = clean(text).match(/\b(?:double|single|extra|xtra|extended|super|crew) cab\b|\S+/gi) ?? [];
  function measure(size: number) {
    context.font = `${options.weight} ${size}px Montserrat, Inter, Arial, sans-serif`;
    const lineHeight = Math.round(size * (options.lineHeightRatio ?? 1.08));
    const available = Math.floor((rect.height - size) / lineHeight) + 1;
    const limit = Math.max(1, Math.min(available, options.maximumLines));
    const lines = layoutTextLines(context, words, rect.width, size === options.minimumSize);
    return { lines, limit, lineHeight };
  }

  // Fit both dimensions before drawing so descenders and the facts row stay clear.
  let low = options.minimumSize;
  let high = options.maximumSize;
  while (low < high) {
    const size = Math.ceil((low + high) / 2);
    const { lines, limit } = measure(size);
    if (lines.length <= limit && lines.every(line => context.measureText(line).width <= rect.width)) low = size;
    else high = size - 1;
  }
  const { lines, limit, lineHeight } = measure(low);
  if (lines.length > limit) {
    lines.length = limit;
    lines[limit - 1] = fitText(context, lines[limit - 1] + '…', rect.width);
  } else if (lines.length > 1 && lines.join(' ') === words.join(' ')) {
    // Like text-wrap: balance, find the narrowest width with the same line count.
    // A short final word can then share a line with its neighbours.
    let min = Math.max(...words.map(word => context.measureText(word).width));
    let max = rect.width;
    while (max - min > 1) {
      const middle = (min + max) / 2;
      const balanced = layoutTextLines(context, words, middle);
      if (balanced.length <= lines.length) {
        max = middle;
        lines.splice(0, lines.length, ...balanced);
      } else min = middle;
    }
  }
  return { fontSize: low, lineHeight, lines };
}

function drawFittedMultilineText(
  context: CanvasRenderingContext2D,
  text: string,
  rect: Rect,
  options: FittedTextOptions,
): FittedTextResult {
  const layout = fittedTextLayout(context, text, rect, options);
  const blockHeight = layout.fontSize + Math.max(0, layout.lines.length - 1) * layout.lineHeight;
  const top = options.verticalAlign === 'center'
    ? rect.y + Math.max(0, (rect.height - blockHeight) / 2)
    : rect.y;
  const firstBaseline = top + layout.fontSize * .82;

  layout.lines.forEach((line, index) => {
    context.fillText(line, rect.x, firstBaseline + index * layout.lineHeight);
  });

  return {
    bottom: firstBaseline + Math.max(0, layout.lines.length - 1) * layout.lineHeight + layout.fontSize * .2,
    fontSize: layout.fontSize,
    lines: layout.lines,
  };
}

function wrapText(context: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number, lines = 2): number {
  const words = text.split(/\s+/).filter(Boolean);
  const output: string[] = [];
  let wordIndex = 0;

  while (wordIndex < words.length && output.length < lines) {
    let line = '';
    while (wordIndex < words.length) {
      const candidate = line ? `${line} ${words[wordIndex]}` : words[wordIndex];
      if (line && context.measureText(candidate).width > maxWidth) break;
      line = candidate;
      wordIndex += 1;
      if (context.measureText(line).width > maxWidth) break;
    }

    if (output.length === lines - 1 && wordIndex < words.length) {
      line = `${line} ${words.slice(wordIndex).join(' ')}`.trim();
      wordIndex = words.length;
    }

    if (line) output.push(fitText(context, line, maxWidth));
  }

  output.forEach((value, index) => context.fillText(value, x, y + index * lineHeight));
  return y + output.length * lineHeight;
}

function drawCover(context: CanvasRenderingContext2D, image: HTMLImageElement, rect: Rect, radius: number) {
  const sourceWidth = image.naturalWidth || image.width;
  const sourceHeight = image.naturalHeight || image.height;
  if (!sourceWidth || !sourceHeight) return;
  const scale = Math.max(rect.width / sourceWidth, rect.height / sourceHeight);
  const cropWidth = rect.width / scale;
  const cropHeight = rect.height / scale;
  context.save();
  roundedPath(context, rect, radius);
  context.clip();
  context.drawImage(
    image,
    Math.max(0, (sourceWidth - cropWidth) / 2),
    Math.max(0, (sourceHeight - cropHeight) / 2),
    cropWidth,
    cropHeight,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
  );
  context.restore();
}

export function marketplaceAdImageSource(source: string, origin: string): string {
  try {
    const url = new URL(source, origin);
    if (url.origin === origin && url.pathname.startsWith('/api/asset-register/uploads/')) {
      url.searchParams.set('share', '1');
      return url.href;
    }
  } catch { /* Preserve sources that are not URLs for the image loader to handle. */ }
  return source;
}

export async function loadImage(source: string): Promise<HTMLImageElement | null> {
  if (!source || typeof Image === 'undefined') return null;
  return new Promise((resolve) => {
    const image = new Image();
    image.decoding = 'async';
    if (!source.startsWith('data:') && !source.startsWith('blob:')) image.crossOrigin = 'anonymous';
    const timeout = setTimeout(() => finish(null), 15_000);
    function finish(result: HTMLImageElement | null) {
      clearTimeout(timeout);
      image.onload = null;
      image.onerror = null;
      resolve(result);
    }
    image.onload = () => finish(image);
    image.onerror = () => finish(null);
    // Canvas exports need same-origin bytes, not a redirect to private object storage.
    image.src = typeof window === 'undefined' ? source : marketplaceAdImageSource(source, window.location.origin);
  });
}

function isGenericEquipmentPlaceholder(source: string): boolean {
  const normalized = clean(source).split(/[?#]/)[0].toLowerCase();
  return normalized.endsWith('/brand/tractor.png') || normalized === 'brand/tractor.png';
}

function drawCameraIcon(context: CanvasRenderingContext2D, rect: Rect, color: string, subtle = false) {
  const tileSize = Math.max(78, Math.min(132, Math.min(rect.width, rect.height) * .34));
  const tile: Rect = {
    x: rect.x + (rect.width - tileSize) / 2,
    y: rect.y + (rect.height - tileSize) / 2 - tileSize * .08,
    width: tileSize,
    height: tileSize,
  };
  const foreground = subtle ? '#91a69c' : contrast(color);
  const width = tileSize * .57;
  const height = tileSize * .38;
  const x = tile.x + (tile.width - width) / 2;
  const y = tile.y + tile.height * .35;
  const lineWidth = Math.max(4, tileSize * .047);

  context.save();
  context.shadowColor = subtle ? 'transparent' : 'rgba(8, 35, 28, .2)';
  context.shadowBlur = 16;
  context.shadowOffsetY = 7;
  if (!subtle) fillRounded(context, tile, tileSize * .25, color);
  context.shadowColor = 'transparent';
  context.strokeStyle = foreground;
  context.fillStyle = foreground;
  context.lineWidth = subtle ? Math.max(2, tileSize * .03) : lineWidth;
  context.lineCap = 'round';
  context.lineJoin = 'round';

  roundedPath(context, { x, y, width, height }, tileSize * .07);
  context.stroke();

  context.beginPath();
  context.moveTo(x + width * .2, y);
  context.lineTo(x + width * .32, y - tileSize * .1);
  context.lineTo(x + width * .62, y - tileSize * .1);
  context.lineTo(x + width * .74, y);
  context.stroke();

  context.beginPath();
  context.arc(x + width * .5, y + height * .53, tileSize * .115, 0, Math.PI * 2);
  context.stroke();
  context.beginPath();
  context.arc(x + width * .5, y + height * .53, tileSize * .035, 0, Math.PI * 2);
  context.fill();

  context.beginPath();
  context.arc(x + width * .82, y + height * .23, tileSize * .025, 0, Math.PI * 2);
  context.fill();

  context.globalAlpha = .75;
  context.lineWidth = Math.max(2, tileSize * .025);
  context.beginPath();
  context.moveTo(tile.x + tile.width * .76, tile.y + tile.height * .19);
  context.lineTo(tile.x + tile.width * .76, tile.y + tile.height * .31);
  context.moveTo(tile.x + tile.width * .7, tile.y + tile.height * .25);
  context.lineTo(tile.x + tile.width * .82, tile.y + tile.height * .25);
  context.stroke();
  context.restore();
}

function drawPhoto(
  context: CanvasRenderingContext2D,
  content: MarketplaceAdContent,
  image: HTMLImageElement | null,
  index: number,
  rect: Rect,
) {
  if (image) {
    // A phone portrait in a landscape slot must still show the whole machine.
    const ratio = ((image.naturalWidth || image.width) / (image.naturalHeight || image.height)) / (rect.width / rect.height);
    if (ratio > 1.17 || ratio < .80) {
      context.save();
      roundedPath(context, rect, 0);
      context.clip();
      context.filter = 'blur(18px) brightness(.62)';
      drawCover(context, image, { x: rect.x - 36, y: rect.y - 36, width: rect.width + 72, height: rect.height + 72 }, 0);
      context.restore();
      const width = rect.width * Math.min(1, ratio);
      const height = rect.height / Math.max(1, ratio);
      context.drawImage(image, rect.x + (rect.width - width) / 2, rect.y + (rect.height - height) / 2, width, height);
    } else {
      drawCover(context, image, rect, 0);
    }
    return;
  }
  context.save();
  context.fillStyle = '#e3ebe7';
  context.fillRect(rect.x, rect.y, rect.width, rect.height);
  drawCameraIcon(context, rect, content.brand.primaryColor);
  context.fillStyle = '#314d42';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = '750 20px Montserrat, Inter, Arial, sans-serif';
  const af = content.brand.language === 'af';
  const label = index ? (af ? 'Foto' : 'Photo') + ' ' + (index + 1) : (af ? 'Hooffoto' : 'Main photo');
  context.fillText(label, rect.x + rect.width / 2, rect.y + rect.height * .83);
  context.restore();
}

function drawBrandHeader(
  context: CanvasRenderingContext2D,
  content: MarketplaceAdContent,
  logo: HTMLImageElement | null,
  rect: Rect,
  options: { foreground: string; logoWidth?: number; size: number } ,
) {
  const foreground = options.foreground;
  if (logo) {
    const sourceWidth = logo.naturalWidth || logo.width;
    const sourceHeight = Math.max(1, logo.naturalHeight || logo.height);
    const maximumPlateWidth = Math.min(options.logoWidth ?? 196, rect.width * .43);
    const plateHeight = Math.min(92, rect.height - 4);
    const scale = Math.min((maximumPlateWidth - 24) / sourceWidth, (plateHeight - 20) / sourceHeight);
    const logoWidth = sourceWidth * scale;
    const logoHeight = sourceHeight * scale;
    const plateWidth = logoWidth + 24;
    const plate: Rect = {
      x: rect.x,
      y: rect.y + (rect.height - plateHeight) / 2,
      width: plateWidth,
      height: plateHeight,
    };
    if (content.brand.logoBackground !== false) {
      context.save();
      context.shadowColor = 'rgba(8, 35, 28, .12)';
      context.shadowBlur = 10;
      context.shadowOffsetY = 3;
      fillRounded(context, plate, 14, 'rgba(255, 255, 255, .96)');
      context.restore();
      strokeRounded(context, plate, 14, 'rgba(16, 50, 40, .11)', 1);
    }
    context.drawImage(
      logo,
      plate.x + (plate.width - logoWidth) / 2,
      plate.y + (plate.height - logoHeight) / 2,
      logoWidth,
      logoHeight,
    );
    const nameX = plate.x + plate.width + 20;
    const nameWidth = Math.max(96, rect.x + rect.width - nameX);
    context.save();
    context.fillStyle = foreground;
    context.textBaseline = 'alphabetic';
    drawFittedMultilineText(context, content.sellerCompany, {
      x: nameX,
      y: rect.y,
      width: nameWidth,
      height: rect.height,
    }, {
      weight: 850,
      maximumSize: options.size,
      minimumSize: 18,
      maximumLines: 2,
      lineHeightRatio: 1.06,
      verticalAlign: 'center',
    });
    context.restore();
  } else {
    context.save();
    context.fillStyle = foreground;
    context.textBaseline = 'alphabetic';
    drawFittedMultilineText(context, content.sellerCompany, rect, {
      weight: 900,
      maximumSize: options.size,
      minimumSize: 20,
      maximumLines: 2,
      lineHeightRatio: 1.06,
      verticalAlign: 'center',
    });
    context.restore();
  }
}

function drawPlatformCredit(context: CanvasRenderingContext2D, x: number, y: number, color: string) {
  context.save();
  context.fillStyle = color;
  context.font = '650 18px Montserrat, Inter, Arial, sans-serif';
  context.textAlign = 'right';
  context.textBaseline = 'middle';
  context.fillText('Powered by atASSET', x, y);
  context.restore();
}

function displayWebsite(value: string): string {
  return clean(value)
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '');
}

function displayPhone(value: string): string {
  const raw = clean(value);
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('27')) {
    return `+27 ${digits.slice(2, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  }
  if (digits.length === 10 && digits.startsWith('0')) {
    return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
  }
  return raw;
}

function optionalBrandContacts(content: MarketplaceAdContent): string[] {
  return [clean(content.brand.email), displayWebsite(content.brand.website)].filter(Boolean);
}

function drawPriceCard(context: CanvasRenderingContext2D, content: MarketplaceAdContent, area: DealerLayout['price']) {
  const { amount: price, vat } = advertPrice(content.askingPriceExVat, content.brand);
  const { x, y, width, height, ink, size } = area;
  context.save();
  context.fillStyle = ink;
  context.textBaseline = 'middle';
  context.textAlign = 'left';
  const priceSize = setFittedFont(context, price, width, 950, size, 26);
  const top = y + (height - priceSize - 44) / 2;
  context.fillText(price, x, top + 44 + priceSize / 2, width);

  // Group VAT with the label even on the wide Price focus banner.
  const label = content.brand.language === 'af' ? 'Vraprys' : 'Asking price';
  const gap = 16;
  const labelSize = setFittedFont(context, label + vat, width - 2 * gap - 2, 750, 30, 22);
  const divider = x + context.measureText(label).width + gap;
  context.fillText(label, x, top + 15);
  context.fillText(vat, divider + gap + 2, top + 15);
  context.globalAlpha = .75;
  context.fillRect(Math.round(divider), top + (30 - labelSize) / 2, 3, labelSize);
  context.restore();
}

function drawHeading(context: CanvasRenderingContext2D, content: MarketplaceAdContent, area: DealerLayout['heading']) {
  const { x, y, width, height, ink, size } = area;
  const title = naturalTitle(content.title);
  const meta = equipmentMeta(content);
  const maxLines = height < 180 ? 3 : 5;
  context.save();
  context.textAlign = 'left';
  context.textBaseline = 'alphabetic';
  context.fillStyle = ink;
  const result = drawFittedMultilineText(context, title, { x, y, width, height: height - 46 }, {
    weight: 860, maximumSize: size, minimumSize: 26, maximumLines: maxLines,
    lineHeightRatio: 1.06, verticalAlign: 'center',
  });
  setFittedFont(context, meta, width, 690, 30, 19);
  context.fillText(fitText(context, meta, width), x, result.bottom + 36);
  context.restore();
}

function drawContactDetails(context: CanvasRenderingContext2D, content: MarketplaceAdContent, area: DealerLayout['contact']) {
  const { x, y, width, height, ink, size } = area;
  const optional = optionalBrandContacts(content);
  const company = clean(content.sellerCompany);
  const name = company && company.toLowerCase() !== clean(content.sellerName).toLowerCase()
    ? clean(content.sellerName) : '';
  const phone = displayPhone(content.sellerPhone);
  const stacked = width < 600;
  const compact = stacked && height < 150;
  const nameSize = compact ? 30 : 32;
  const detailSize = compact || (!stacked && optional.length > 1) ? 25 : 27;
  const gap = compact || !stacked ? 6 : 8;
  context.save();
  context.fillStyle = ink;
  context.textBaseline = 'middle';
  context.textAlign = 'left';

  const phoneWidth = stacked ? width : width * .5;
  const phoneSize = setFittedFont(context, phone, phoneWidth, 840, size, 18);
  const phoneFont = context.font;
  const columnWidth = stacked || !phone ? width : width - Math.min(phoneWidth, context.measureText(phone).width) - 28;
  // If an address needs the full header, put it below the name and number.
  context.font = '620 23px Montserrat, Inter, Arial, sans-serif';
  const fullRow = !stacked && optional.some(line => context.measureText(line).width > columnWidth);
  const primaryHeight = fullRow && phone ? Math.max(nameSize, phoneSize) : name ? nameSize : 0;
  const numberHeight = stacked && phone ? phoneSize : 0;
  const rows = Number(primaryHeight > 0) + Number(numberHeight > 0) + optional.length;
  const block = primaryHeight + numberHeight + optional.length * detailSize + Math.max(0, rows - 1) * gap;
  let top = y + (height - block) / 2;
  if (name) {
    setFittedFont(context, name, columnWidth, 730, nameSize, 18);
    context.fillText(fitText(context, name, columnWidth), x, top + primaryHeight / 2);
  }
  if (phone) {
    context.font = phoneFont;
    context.textAlign = stacked ? 'left' : 'right';
    const phoneY = stacked ? top + (name ? primaryHeight + gap : 0) + phoneSize / 2
      : fullRow ? top + primaryHeight / 2 : y + height / 2;
    context.fillText(phone, stacked ? x : x + width, phoneY, phoneWidth);
  }
  if (primaryHeight) top += primaryHeight + gap;
  if (numberHeight) top += numberHeight + gap;
  context.textAlign = 'left';
  const detailWidth = fullRow ? width : columnWidth;
  for (const line of optional) {
    setFittedFont(context, line, detailWidth, 620, detailSize, 15);
    // A truncated email or URL is unusable. Keep the complete address.
    context.fillText(line, x, top + detailSize / 2, detailWidth);
    top += detailSize + gap;
  }
  context.restore();
}

function drawAim4priceStandardPhoto(
  context: CanvasRenderingContext2D,
  content: MarketplaceAdContent,
  image: HTMLImageElement | null,
  rect: Rect,
  primary: boolean,
) {
  context.save();
  context.shadowColor = 'rgba(9, 35, 28, .13)';
  context.shadowBlur = primary ? 24 : 14;
  context.shadowOffsetY = primary ? 12 : 7;
  fillRounded(context, rect, primary ? 28 : 17, '#edf3f0');
  context.restore();

  if (image) {
    drawCover(context, image, rect, primary ? 27 : 16);
  } else {
    const gradient = context.createLinearGradient(rect.x, rect.y, rect.x + rect.width, rect.y + rect.height);
    gradient.addColorStop(0, '#eff5f2');
    gradient.addColorStop(1, '#dfeae5');
    fillRounded(context, rect, primary ? 27 : 16, gradient);
    drawCameraIcon(context, rect, content.brand.primaryColor, true);
    if (primary) {
      context.save();
      context.fillStyle = '#60766e';
      context.font = '750 18px Montserrat, Inter, Arial, sans-serif';
      context.textAlign = 'center';
      context.fillText('Main photo', rect.x + rect.width / 2, rect.y + rect.height * .75);
      context.restore();
    }
  }

  strokeRounded(context, rect, primary ? 27 : 16, primary ? '#d2ded9' : '#ffffff', primary ? 2 : 3);
}

function drawAim4priceStandardDetail(
  context: CanvasRenderingContext2D,
  label: string,
  value: string,
  rect: Rect,
) {
  fillRounded(context, rect, 13, '#ffffff');
  strokeRounded(context, rect, 13, '#d6e2dd', 2);
  context.save();
  context.fillStyle = '#6b7e77';
  context.font = '750 16px Montserrat, Inter, Arial, sans-serif';
  context.fillText(label, rect.x + 18, rect.y + 26);
  context.fillStyle = '#17362c';
  setFittedFont(context, value, rect.width - 36, 850, 24, 17);
  context.fillText(fitText(context, value, rect.width - 36), rect.x + 18, rect.y + 60);
  context.restore();
}

function drawAim4priceStandardContact(
  context: CanvasRenderingContext2D,
  content: MarketplaceAdContent,
  rect: Rect,
) {
  fillRounded(context, rect, 16, '#f7faf8');
  strokeRounded(context, rect, 16, '#165f49', 2);
  const optional = optionalBrandContacts(content);
  context.save();
  context.fillStyle = '#17362c';
  context.font = '850 22px Montserrat, Inter, Arial, sans-serif';
  context.fillText(fitText(context, content.sellerCompany, rect.width - 36), rect.x + 18, rect.y + 34);
  context.fillStyle = '#526b62';
  context.font = '700 17px Montserrat, Inter, Arial, sans-serif';
  const primary = [clean(content.sellerName), displayPhone(content.sellerPhone)].filter(Boolean).join(' · ');
  context.fillText(fitText(context, primary, rect.width - 36), rect.x + 18, rect.y + 70);
  optional.slice(0, 2).forEach((line, index) => {
    context.fillText(fitText(context, line, rect.width - 36), rect.x + 18, rect.y + 104 + index * 28);
  });
  context.restore();
}

async function renderAim4priceStandardCanvas(
  context: CanvasRenderingContext2D,
  content: MarketplaceAdContent,
  includeImages: boolean,
  requireImages = false,
): Promise<void> {
  const sources = includeImages ? content.imageUrls.slice(0, 4) : [];
  const images = await Promise.all([
    ...sources.map((source) => isGenericEquipmentPlaceholder(source) ? Promise.resolve(null) : loadImage(source)),
  ]);
  if (requireImages && sources.some((source, index) => !isGenericEquipmentPlaceholder(source) && !images[index])) {
    throw new Error('An advert photo could not be loaded. Please retry the JPEG download.');
  }

  const width = MARKETPLACE_AD_WIDTH;
  const height = MARKETPLACE_AD_HEIGHT;
  const frame: Rect = { x: 36, y: 36, width: width - 72, height: height - 72 };
  const stripHeight = hasValueStrip(content) ? 84 : 0;
  const photoArea: Rect = { x: 64, y: 72, width: 904, height: 764 - stripHeight };
  const contentX = 1010;
  const contentWidth = 526;
  const thumbGap = 14;
  const thumbHeight = 158;
  const photoRowGap = 16;
  const mainHeight = photoArea.height - thumbHeight - photoRowGap;
  const thumbWidth = (photoArea.width - thumbGap * 2) / 3;

  context.clearRect(0, 0, width, height);
  const background = context.createLinearGradient(0, 0, width, height);
  background.addColorStop(0, '#edf3f0');
  background.addColorStop(1, '#dfe9e4');
  context.fillStyle = background;
  context.fillRect(0, 0, width, height);

  context.save();
  context.shadowColor = 'rgba(12, 28, 24, .11)';
  context.shadowBlur = 30;
  context.shadowOffsetY = 18;
  fillRounded(context, frame, 40, '#ffffff');
  context.restore();
  strokeRounded(context, frame, 40, '#d7e1dd', 2);
  const mainPhoto: Rect = { ...photoArea, height: mainHeight };
  drawAim4priceStandardPhoto(context, content, images[0] ?? null, mainPhoto, true);
  for (let index = 0; index < 3; index += 1) {
    drawAim4priceStandardPhoto(context, content, images[index + 1] ?? null, {
      x: photoArea.x + index * (thumbWidth + thumbGap),
      y: photoArea.y + mainHeight + photoRowGap,
      width: thumbWidth,
      height: thumbHeight,
    }, false);
  }

  context.save();
  context.strokeStyle = '#e0e8e4';
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(989, 78);
  context.lineTo(989, 824);
  context.stroke();
  context.restore();

  drawValueStrip(context, content, {x:64,y:768,width:904,height:68});
  if (content.location) {
    context.save();
    context.fillStyle = '#61756e';
    context.font = '750 17px Montserrat, Inter, Arial, sans-serif';
    context.textAlign = 'right';
    context.fillText(fitText(context, content.location, 280), contentX + contentWidth, 104);
    context.restore();
  }

  const { amount: price, vat } = advertPrice(content.askingPriceExVat, content.brand);
  context.save();
  context.fillStyle = '#102f26';
  setFittedFont(context, price, contentWidth - 128, 950, 68, 48);
  context.fillText(price, contentX, 196);
  const priceWidth = context.measureText(price).width;
  context.font = '850 21px Montserrat, Inter, Arial, sans-serif';
  context.fillText(vat, contentX + Math.min(contentWidth - 110, priceWidth + 20), 190);
  context.fillStyle = '#17362c';
  context.font = '850 40px Montserrat, Inter, Arial, sans-serif';
  const titleBottom = wrapText(context, naturalTitle(content.title), contentX, 252, contentWidth, 44, 2);
  context.fillStyle = '#63776f';
  context.font = '700 18px Montserrat, Inter, Arial, sans-serif';
  const metaY = titleBottom - 15;
  context.fillText(fitText(context, equipmentMeta(content), contentWidth), contentX, metaY);
  context.restore();

  const detailGap = 12;
  const detailWidth = (contentWidth - detailGap) / 2;
  const detailHeight = 72;
  const detailTop = Math.max(376, metaY + 28);
  const secondDetailTop = detailTop + detailHeight + detailGap;
  const contactTop = secondDetailTop + detailHeight + 18;
  drawAim4priceStandardDetail(context, 'Year', content.year || 'N/A', { x: contentX, y: detailTop, width: detailWidth, height: detailHeight });
  drawAim4priceStandardDetail(context, 'Usage', content.usage || 'Not set', { x: contentX + detailWidth + detailGap, y: detailTop, width: detailWidth, height: detailHeight });
  drawAim4priceStandardDetail(context, 'Condition', content.condition || 'Not set', { x: contentX, y: secondDetailTop, width: detailWidth, height: detailHeight });
  drawAim4priceStandardDetail(context, 'Equipment', content.familyLabel || 'Equipment', { x: contentX + detailWidth + detailGap, y: secondDetailTop, width: detailWidth, height: detailHeight });
  drawAim4priceStandardContact(context, content, { x: contentX, y: contactTop, width: contentWidth, height: 168 });
  drawPlatformCredit(context, contentX + contentWidth, 834, '#17362c');
}

function drawDealerAdvert(
  context: CanvasRenderingContext2D,
  content: MarketplaceAdContent,
  logo: HTMLImageElement | null,
  images: (HTMLImageElement | null)[],
) {
  const layout = dealerLayout(content.brand);
  context.fillStyle = layout.background;
  context.fillRect(0, 0, MARKETPLACE_AD_WIDTH, MARKETPLACE_AD_HEIGHT);
  layout.photos.forEach((rect, index) => drawPhoto(context, content, images[index] ?? null, index, rect));
  for (const panel of layout.panels) {
    context.fillStyle = panel.color;
    context.fillRect(panel.x, panel.y, panel.width, panel.height);
  }
  const identity = content.sellerCompany ? content : { ...content, sellerCompany: content.sellerName };
  drawBrandHeader(context, identity, logo, layout.dealer, {
    foreground: layout.dealer.ink, size: layout.dealer.size, logoWidth: 210,
  });
  drawHeading(context, content, layout.heading);
  drawPriceCard(context, content, layout.price);
  drawContactDetails(context, content, layout.contact);

  const ink = contrast(layout.footer);
  context.fillStyle = layout.footer;
  context.fillRect(0, 846, MARKETPLACE_AD_WIDTH, 54);
  context.save();
  context.fillStyle = ink;
  context.globalAlpha = .18;
  context.fillRect(0, 846, MARKETPLACE_AD_WIDTH, 2);
  context.restore();
  drawValueStrip(context, content, { x: 22, y: 846, width: 902, height: 54 }, ink);
  if (content.location) {
    const withRating = hasValueStrip(content);
    context.save();
    context.fillStyle = ink;
    context.textBaseline = 'middle';
    context.textAlign = withRating ? 'right' : 'left';
    const locationWidth = withRating ? 394 : 1200;
    setFittedFont(context, content.location, locationWidth, 680, 25, 18);
    context.fillText(fitText(context, content.location, locationWidth), withRating ? 1312 : 40, 873);
    context.restore();
  }
  drawPlatformCredit(context, 1560, 873, ink);
}

export async function renderMarketplaceAdCanvas(
  canvas: HTMLCanvasElement,
  content: MarketplaceAdContent,
  options: { useBestPhotoFit?: boolean; includeImages?: boolean; requireImages?: boolean; thumbnail?: boolean } = {},
): Promise<AdTemplateId> {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is unavailable.');
  if (content.design !== 'aim4price-marketplace' && content.brand.language === 'af') {
    content = {
      ...content,
      usage: content.usage.replace(/hours?$/i, 'uur').replace(/% worked$/i, '% gewerk').replace(/^Usage not set$/i, ''),
      condition: afConditions[content.condition.toLowerCase()] ?? content.condition,
    };
  }
  if (content.design !== 'aim4price-marketplace' && content.brand.customDesign) {
    if (typeof document !== 'undefined' && 'fonts' in document) await document.fonts.ready.catch(() => undefined);
    await renderCustomAd(canvas, content, loadImage, options);
    return content.brand.templateId;
  }
  const scale = options.thumbnail ? 480 / MARKETPLACE_AD_WIDTH : 1;
  canvas.width = MARKETPLACE_AD_WIDTH * scale;
  canvas.height = MARKETPLACE_AD_HEIGHT * scale;
  if (scale !== 1) context.scale(scale, scale);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  if (typeof document !== 'undefined' && 'fonts' in document) await document.fonts.ready.catch(() => undefined);

  if (content.design === 'aim4price-marketplace') {
    await renderAim4priceStandardCanvas(context, content, options.includeImages !== false, options.requireImages);
    return 'showcase';
  }

  const selectedTemplate = content.brand.templateId;
  const templateId = options.useBestPhotoFit === false
    ? selectedTemplate
    : resolveAdTemplateForPhotoCount(selectedTemplate, content.imageUrls.length);
  const imageCount = getAdTemplatePhotoCount(templateId);
  const sources = options.includeImages === false ? [] : content.imageUrls.slice(0, imageCount);
  const [logo, ...images] = await Promise.all([
    loadImage(content.brand.logoUrl),
    ...sources.map((source) => isGenericEquipmentPlaceholder(source) ? Promise.resolve(null) : loadImage(source)),
  ]);

  if (options.requireImages && sources.some((source, index) => !isGenericEquipmentPlaceholder(source) && !images[index])) {
    throw new Error('An advert photo could not be loaded. Please retry the JPEG download.');
  }

  const resolved = templateId === selectedTemplate ? content
    : { ...content, brand: { ...content.brand, templateId } };
  drawDealerAdvert(context, resolved, logo, images);
  return templateId;
}

function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('JPEG export failed.')), 'image/jpeg', .92);
  });
}

export async function createMarketplaceAdJpeg(
  listing: MarketplaceListing,
  options: MarketplaceAdJpegOptions = {},
): Promise<{ blob: Blob; templateId: AdTemplateId }> {
  if (typeof document === 'undefined') throw new Error('JPEG export is only available in the browser.');
  const content = marketplaceListingToAdContent(listing, options);
  const canvas = document.createElement('canvas');
  const templateId = await renderMarketplaceAdCanvas(canvas, content, {
    includeImages: true, useBestPhotoFit: true, requireImages: true,
  });
  return { blob: await canvasBlob(canvas), templateId };
}

export function downloadMarketplaceAd(blob: Blob, filename: string) {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 800);
}

export function marketplaceAdFilename(title: string): string {
  const safe = clean(title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'advert';
  return `${safe}-atASSET-ad.jpg`;
}

