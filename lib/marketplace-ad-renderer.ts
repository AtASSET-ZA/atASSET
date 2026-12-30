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

function comparisonText(content: MarketplaceAdContent): string {
  if (content.showDealRating === false) return '';
  const comparison = sellingPriceComparison(content);
  if (!comparison) return '';
  if (content.brand.language === 'af') return afrikaansComparison(comparison);
  return comparison.basis === 'realistic' ? `${comparison.label} · ${comparison.difference}` : comparison.difference;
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
  if (content.design === 'aim4price-marketplace') {
    const usage = clean(content.usage).replace(/^1 hours$/, '1 hour').replace(/(\d),(?=\d{3}\b)/g, '$1 ');
    const facts = distinctValues([inTitle ? '' : year, usage, content.condition])
      .filter(value => !/^(?:n\/a|not applicable|not assessed|unknown|.*not set)$/i.test(value));
    if (facts.length) return facts.join(' · ');
    const family = clean(content.familyLabel);
    return /^(?:equipment|manual|asset|other)$/i.test(family) || clean(content.title).toLowerCase().includes(family.toLowerCase()) ? '' : family;
  }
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
  // Owner-created listings store contact details and VAT in a snapshot too.
  // A saved choice must survive a different default in the showroom and share dialogs.
  const ownerLayout = listing.adBrand?.customDesign || listing.adBrand?.brandKitId ? undefined : listing.adBrand?.ownerLayout;
  const design = ownerLayout === 'automatic' ? 'aim4price-marketplace'
    : ownerLayout === 'selected' ? 'saved-brand'
    : options.design ?? (listing.adBrand ? 'saved-brand' : 'aim4price-marketplace');
  const standard = design === 'aim4price-marketplace';
  const brand = resolveMarketplaceBrand(listing, design);
  const calculatedRating = calculateMarketplaceDealRating({
    askingPriceExVat: listing.askingPriceExVat,
    aim4priceValueExVat: listing.aim4priceValueExVat,
    isManualEquipment: isManualListing(listing),
  }).rating;

  return {
    title: standard ? clean(listing.title) || listingTitle(listing) : listingTitle(listing),
    year: listing.detailFacts ? listing.detailFacts.find(fact => fact.key === 'year')?.value ?? '' : listingYear(listing),
    usage: listing.detailFacts
      ? listing.detailFacts.find(fact => fact.key === 'usage' || (standard && fact.key === 'size'))?.value ?? ''
      : standard && listing.usageUnit === 'none' ? '' : listingUsage(listing),
    condition: listing.detailFacts ? listing.conditionLabel ?? listing.detailFacts.find(fact => fact.key === 'condition')?.value ?? ''
      : titleCase(clean(listing.conditionLabel || listing.conditionKey) || 'Condition not set'),
    familyLabel: titleCase(familyLabel),
    askingPriceExVat: Number(listing.askingPriceExVat) || 0,
    aim4priceValueExVat: Number(listing.aim4priceValueExVat) || null,
    realisticSellingPriceExVat: listing.realisticSellingPriceExVat,
    sellingPriceNeedsReview: listing.sellingPriceNeedsReview,
    dealRating: isRating(listing.dealRating) ? listing.dealRating : calculatedRating,
    showDealRating: listing.showDealRating !== false,
    sellerName: clean(brand.contactName || listing.sellerName),
    sellerPhone: clean(brand.phone || listing.sellerPhone),
    sellerCompany: ownerLayout ? clean(brand.businessName) : clean(brand.businessName || listing.sellerCompany) || 'Marketplace seller',
    location: [clean(listing.area), clean(listing.province)].filter(Boolean).join(', ') || (standard ? clean(listing.location) : ''),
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

function drawCameraIcon(context: CanvasRenderingContext2D, rect: Rect, color: string) {
  const tileSize = Math.max(78, Math.min(132, Math.min(rect.width, rect.height) * .34));
  const tile: Rect = {
    x: rect.x + (rect.width - tileSize) / 2,
    y: rect.y + (rect.height - tileSize) / 2 - tileSize * .08,
    width: tileSize,
    height: tileSize,
  };
  const foreground = contrast(color);
  const width = tileSize * .57;
  const height = tileSize * .38;
  const x = tile.x + (tile.width - width) / 2;
  const y = tile.y + tile.height * .35;
  const lineWidth = Math.max(4, tileSize * .047);

  context.save();
  context.shadowColor = 'rgba(8, 35, 28, .2)';
  context.shadowBlur = 16;
  context.shadowOffsetY = 7;
  fillRounded(context, tile, tileSize * .25, color);
  context.shadowColor = 'transparent';
  context.strokeStyle = foreground;
  context.fillStyle = foreground;
  context.lineWidth = lineWidth;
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

function drawPlatformCredit(context: CanvasRenderingContext2D, x: number, y: number, color: string, size = 18) {
  context.save();
  context.fillStyle = color;
  context.font = '650 ' + size + 'px Montserrat, Inter, Arial, sans-serif';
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
  const labelSize = setFittedFont(context, label + vat, width - 2 * gap - 2, 750, content.design === 'aim4price-marketplace' ? 36 : 30, 22);
  const divider = x + context.measureText(label).width + gap;
  context.fillText(label, x, top + 15);
  context.fillText(vat, divider + gap + 2, top + 15);
  context.globalAlpha = .75;
  context.fillRect(Math.round(divider), top + (30 - labelSize) / 2, 3, labelSize);
  context.restore();
}

function drawHeading(context: CanvasRenderingContext2D, content: MarketplaceAdContent, area: DealerLayout['heading']) {
  const { x, y, width, height, ink, size } = area;
  const standard = content.design === 'aim4price-marketplace';
  const title = naturalTitle(content.title);
  const meta = equipmentMeta(content);
  const maxLines = standard ? 7 : height < 180 ? 3 : 5;
  context.save();
  context.textAlign = 'left';
  context.textBaseline = 'alphabetic';
  context.fillStyle = ink;
  const factsHeight = standard ? (meta ? 52 : 0) : 46;
  const result = drawFittedMultilineText(context, title, { x, y, width, height: height - factsHeight }, {
    weight: 860, maximumSize: size, minimumSize: standard ? 22 : 26, maximumLines: maxLines,
    lineHeightRatio: 1.06, verticalAlign: 'center',
  });
  if (meta) {
    setFittedFont(context, meta, width, 690, standard ? 38 : 30, 19);
    context.fillText(fitText(context, meta, width), x, result.bottom + (standard ? 43 : 36));
  }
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

// The first photo always stays first. Size each row or column by aspect
// ratio, with a minimum share so a portrait detail never becomes a sliver.
const photoGap = 8;
function photoStrip(aspects: number[], area: Rect, vertical = false): Rect[] {
  const weights = aspects.map(ratio => vertical ? 1 / ratio : ratio);
  const sum = weights.reduce((a, b) => a + b, 0);
  const span = (vertical ? area.height : area.width) - photoGap * (weights.length - 1);
  let edge = 0;
  let total = 0;
  return weights.map((weight, i) => {
    total += weight;
    const previous = edge;
    const start = previous + i * photoGap;
    edge = Math.round(span * total / sum);
    const size = edge - previous;
    return vertical ? { ...area, y: area.y + start, height: size } : { ...area, x: area.x + start, width: size };
  });
}

function standardPhotos(images: HTMLImageElement[], hasContact: boolean) {
  const ratios = images.map(image => Math.max(.55, Math.min(3, image.naturalWidth / image.naturalHeight)));
  const clamp = (value: number, min: number, max: number) => Math.round(Math.max(min, Math.min(value, max)));
  const rowRatio = ratios.reduce((sum, ratio) => sum + ratio, 0);
  if (!images.length) return { frames: [], width: 1000, height: 694, banner: false };
  if (images.length <= 2) {
    const row = (width: number, height: number, banner = false) => ({
      frames: photoStrip(ratios, { x: 0, y: 0, width, height }), width, height, banner,
    });
    // Panoramas and two landscape photos get the full width above the details.
    if (rowRatio >= 2.45) return row(1600, clamp(1600 / rowRatio, 446, hasContact ? 490 : 580), true);
    if (rowRatio < 1.23) return row(clamp(900 * rowRatio, 610, 1000), 900);
    if (!hasContact) return row(clamp(830 * rowRatio, 1000, 1080), 834);
    const width = clamp(660 * rowRatio, 1000, 1080);
    return row(width, clamp(1.08 * width / rowRatio, 590, 694));
  }
  const [lead, ...others] = ratios;
  const height = 900;
  const side = lead < 1.16;
  // A portrait leads a column of photos. A landscape leads a row.
  const stripRatio = side ? 1 / others.reduce((sum, ratio) => sum + 1 / ratio, 0) : rowRatio - lead;
  const width = side ? clamp(height * (lead + stripRatio), 920, 1060) : 1000;
  const main = side
    ? { x: 0, y: 0, width: clamp((width - photoGap) * lead / (lead + stripRatio), 476, 670), height }
    : { x: 0, y: 0, width, height: clamp((height - photoGap) * stripRatio / (lead + stripRatio), 540, 680) };
  const x = side ? main.width + photoGap : 0;
  const y = side ? 0 : main.height + photoGap;
  const details = photoStrip(others, { x, y, width: width - x, height: height - y }, side);
  return { frames: [main, ...details], width, height, banner: false };
}

function distinctValues(values: string[]) {
  return values.map(clean).filter((value, i, all) =>
    value && all.findIndex(other => other.toLowerCase() === value.toLowerCase()) === i);
}

function drawStandardLocation(context: CanvasRenderingContext2D, location: string, x: number, y: number, width: number) {
  if (!location) return;
  context.save();
  context.fillStyle = context.strokeStyle = DEFAULT_AD_BRAND_COLORS.primary;
  context.lineWidth = 4;
  context.lineJoin = 'round';
  context.beginPath();
  context.arc(x + 15, y - 4, 13, Math.PI * .8, Math.PI * 2.2);
  context.lineTo(x + 15, y + 16);
  context.closePath();
  context.stroke();
  context.beginPath();
  context.arc(x + 15, y - 4, 4, 0, Math.PI * 2);
  context.fill();
  context.textBaseline = 'middle';
  setFittedFont(context, location, width - 44, 710, 36, 20);
  context.fillText(location, x + 44, y, width - 44);
  context.restore();
}

function standardContact(content: MarketplaceAdContent) {
  const names = distinctValues([content.sellerCompany, content.sellerName])
    .filter(name => !/^(?:(?:atasset|aim4price|marketplace) seller|seller|contact person|n\/a|unknown)$/i.test(name));
  const digits = clean(content.sellerPhone).replace(/\D/g, '');
  const phone = !digits || /^(?:27)?0+$/.test(digits) || /[*•]|xx/i.test(content.sellerPhone) ? '' : displayPhone(content.sellerPhone);
  const contacts = distinctValues(optionalBrandContacts(content));
  return { names, phone, contacts, available: !!(names.length || phone || contacts.length) };
}

function drawStandardContact(context: CanvasRenderingContext2D, contact: ReturnType<typeof standardContact>, left: number, y: number) {
  const { names, phone, contacts } = contact;
  const wide = left === 0;
  const separatePhone = wide && !!phone;
  const dense = names.length + contacts.length >= 3;
  const rows = [
    ...names.map(text => ({ text, size: wide ? (dense ? 38 : 44) : dense ? 28 : 37, weight: 730 })),
    ...(!wide && phone ? [{ text: phone, size: dense ? 52 : 61, weight: 850 }] : []),
    ...contacts.map(text => ({ text, size: wide ? (dense ? 32 : 38) : dense ? 25 : 34, weight: 620 })),
  ];
  const x = wide ? 44 : left + 42;
  const width = wide ? (separatePhone ? 812 : 1240) : 1558 - x;
  context.save();
  context.fillStyle = DEFAULT_AD_BRAND_COLORS.primary;
  context.fillRect(left, y, MARKETPLACE_AD_WIDTH - left, MARKETPLACE_AD_HEIGHT - y);
  context.fillStyle = '#ffffff';
  context.textBaseline = 'middle';
  // Leave the bottom right clear for the platform credit even with a company,
  // person, phone, email and website all supplied.
  const gap = dense ? 6 : 10;
  const height = rows.reduce((sum, row) => sum + row.size, 0) + gap * Math.max(0, rows.length - 1);
  let top = y + ((wide ? MARKETPLACE_AD_HEIGHT : 860) - y - height) / 2;
  for (const { text, size, weight } of rows) {
    setFittedFont(context, text, width, weight, size, 18);
    context.fillText(text, x, top + size / 2, width);
    top += size + gap;
  }
  if (separatePhone) {
    context.textAlign = rows.length ? 'right' : 'left';
    setFittedFont(context, phone, 656, 850, 70, 24);
    context.fillText(phone, rows.length ? 1558 : x, (y + 880) / 2, 656);
  }
  drawPlatformCredit(context, 1558, 870, '#ffffff', 23);
  context.restore();
}

// Older listings can append a year, reading or condition to the title.
// Remove only facts already shown below, preserving seller-written variants.
function standardTitle(content: MarketplaceAdContent) {
  const key = (value: string) => clean(value).toLowerCase().replace(/(\d)[, ](?=\d{3}\b)/g, '$1');
  const facts = [content.year, content.usage, content.condition].map(key);
  const [name, ...parts] = clean(content.title).replace(/^year (?:unknown|not set)\s+/i, '').split(/\s*[·•]\s*/);
  return [name, ...parts.filter(part => !facts.includes(key(part)))].filter(Boolean).join(' ') || content.title;
}

async function renderStandardAdvert(
  context: CanvasRenderingContext2D,
  content: MarketplaceAdContent,
  includeImages: boolean,
  requireImages = false,
) {
  const sources = includeImages
    ? content.imageUrls.filter(url => url && !isGenericEquipmentPlaceholder(url)).slice(0, 4)
    : [];
  const loaded = await Promise.all(sources.map(loadImage));
  if (requireImages && loaded.some(image => !image)) {
    throw new Error('An advert photo could not be loaded. Please retry the JPEG download.');
  }
  const images = loaded.filter((image): image is HTMLImageElement => image !== null);
  const { primary, secondary, accent } = DEFAULT_AD_BRAND_COLORS;
  const locations = distinctValues((content.location ?? '').split(','))
    .filter(part => !/^(?:undisclosed|unknown|n\/a)$/i.test(part));
  const location = locations.length === 1 && /^south africa$/i.test(locations[0]) ? '' : locations.join(', ');
  content = { ...content, title: standardTitle(content) };
  const contact = standardContact(content);
  const photos = standardPhotos(images, contact.available);
  const panel = photos.banner ? 1000 : photos.width;
  const x = panel + 42;
  const width = MARKETPLACE_AD_WIDTH - x - 42;
  const contactTop = !contact.available ? 834 : photos.banner ? 716 : photos.height === 900 ? 658 : photos.height;
  context.save();
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, MARKETPLACE_AD_WIDTH, MARKETPLACE_AD_HEIGHT);
  context.textAlign = 'left';
  photos.frames.forEach((rect, index) => drawPhoto(context, content, images[index], index, rect));

  // Price, VAT and comparison share one area. Keep the price centred when
  // the seller switches the comparison off.
  let priceCenter: number;
  if (!images.length) {
    context.fillStyle = '#e8f3f0';
    context.fillRect(0, 0, panel, contactTop);
    drawStandardLocation(context, location, 60, 96, 880);
    context.fillStyle = accent;
    context.fillRect(60, 160, 90, 10);
    drawHeading(context, content, { x: 60, y: 196, width: 860, height: 372, size: 90, ink: secondary });
    priceCenter = contactTop / 2;
  } else if (photos.banner) {
    drawStandardLocation(context, location, 44, photos.height + 40, 896);
    const top = photos.height + (location ? 72 : 20);
    drawHeading(context, content, { x: 44, y: top, width: 896, height: contactTop - top - 14, size: 53, ink: secondary });
    priceCenter = (photos.height + contactTop) / 2;
  } else {
    drawStandardLocation(context, location, x, 59, width);
    context.fillStyle = accent;
    context.fillRect(x, location ? 104 : 52, 84, 8);
    const top = location ? 128 : 76;
    const divider = contactTop - 242;
    drawHeading(context, content, { x, y: top, width, height: divider - top - 23, size: 64, ink: secondary });
    context.fillStyle = '#cfddd7';
    context.fillRect(x, divider, width, 2);
    priceCenter = contactTop - 121;
  }
  const comparison = comparisonText(content);
  const lines = comparison ? comparison.split(' · ') : [];
  const priceY = priceCenter - (lines.length > 1 ? 118 : comparison ? 105 : 82);
  drawPriceCard(context, content, { x, y: priceY, width, height: 164, ink: primary, size: 88 });
  lines.forEach((line, i) => {
    context.textBaseline = 'middle';
    context.fillStyle = primary;
    setFittedFont(context, line, width, 720, lines.length > 1 ? 26 : 31, 19);
    context.fillText(line, x, priceY + 178 + 31 * i, width);
  });
  drawStandardContact(context, contact, photos.height === 900 ? panel : 0, contactTop);
  context.restore();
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
  const comparison = comparisonText(content);
  if (comparison) {
    context.save();
    context.textAlign = 'left';
    context.textBaseline = 'middle';
    context.fillStyle = ink;
    setFittedFont(context, comparison, 866, 750, 26, 20);
    context.fillText(fitText(context, comparison, 866), 40, 873);
    context.restore();
  }
  if (content.location) {
    context.save();
    context.fillStyle = ink;
    context.textBaseline = 'middle';
    context.textAlign = comparison ? 'right' : 'left';
    const locationWidth = comparison ? 394 : 1200;
    setFittedFont(context, content.location, locationWidth, 680, 25, 18);
    context.fillText(fitText(context, content.location, locationWidth), comparison ? 1312 : 40, 873);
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
  if (content.brand.language === 'af') {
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
    await renderStandardAdvert(context, content, options.includeImages !== false, options.requireImages);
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

