import sharp from 'sharp';
import { previewWidths } from './marketplace-photo';

type Preview = { data: Buffer; mimeType: string };
const cache = new Map<string, Preview>();
const pending = new Map<string, Promise<Preview | null>>();
const maxBytes = 32 * 1024 * 1024;
let bytes = 0;

// Called only after the upload route has checked access. Upload IDs identify immutable files.
export async function marketplacePreview(id: string, size: string, read: () => Promise<Preview | null>) {
  if (!Object.hasOwn(previewWidths, size)) return null;
  const key = size + ':' + id;
  const cached = cache.get(key);
  if (cached) return cached;
  const running = pending.get(key);
  if (running) return running;
  const width = previewWidths[size as keyof typeof previewWidths];
  const task = (async () => {
    const source = await read();
    if (!source || !/^image\/(jpeg|png|webp)$/i.test(source.mimeType)) return null;
    const data = await sharp(source.data, { limitInputPixels: 40000000 })
      .rotate().resize(width, width, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: size === 'gallery' ? 84 : 78, effort: 2 }).toBuffer();
    const preview = data.length < source.data.length ? { data, mimeType: 'image/webp' } : source;
    cache.set(key, preview);
    bytes += preview.data.length;
    for (const [oldKey, old] of cache) {
      if (bytes <= maxBytes && cache.size <= 400) break;
      cache.delete(oldKey);
      bytes -= old.data.length;
    }
    return preview;
  })();
  pending.set(key, task);
  try { return await task; } finally { pending.delete(key); }
}
