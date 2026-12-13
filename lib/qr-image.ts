import { Resvg } from '@resvg/resvg-js';
import { assetQrArtwork } from './asset-qr-artwork';

function qrSvg(value: string, width: number) {
  const { size, paths } = assetQrArtwork(value);
  const shapes = paths.map(({ d, transform }) =>
    `<path d="${d}"${transform ? ` transform="${transform}"` : ''}/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${width}" viewBox="0 0 ${size} ${size}" fill-rule="evenodd"><rect width="100%" height="100%" fill="white"/>${shapes}</svg>`;
}

export function renderQrRaster(value: string, width: number) {
  return new Resvg(qrSvg(value, width), { font: { loadSystemFonts: false } }).render();
}

export async function renderQrImage(value: string, format: 'svg' | 'png', width: number): Promise<Uint8Array> {
  if (format === 'svg') return new TextEncoder().encode(qrSvg(value, width));
  return new Uint8Array(renderQrRaster(value, width).asPng());
}
