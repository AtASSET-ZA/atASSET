// Only atASSET upload paths support variants. Keep external/signed URLs intact.
export const previewWidths = { thumb: 224, card: 640, gallery: 1280 };

export function marketplacePhoto(src: string, size: keyof typeof previewWidths) {
  return /^\/api\/asset-register\/uploads\/[^/?#]+$/.test(src)
    ? `${src}?marketplace=${size}` : src;
}
