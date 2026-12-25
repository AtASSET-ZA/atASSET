import sharp from 'sharp';

// Render once at build time. Mail clients don't reliably display SVG.
const paths = {
  'photo.png': '<rect x="2" y="2" width="20" height="20" rx="3"/><circle cx="16" cy="8" r="2"/><path d="m2 17 6-6 7 7 3-3 4 4"/>',
  'calendar.png': '<rect x="2" y="4" width="20" height="18" rx="3"/><path d="M7 2v5m10-5v5M2 10h20M7 14h1m4 0h1m4 0h1M7 18h1m4 0h1"/>',
  'qr.png': '<path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h4m-7 4h2m5 0h-1M7 7h-.5M18 7h-.5M7 18h-.5"/>',
  'copy.png': '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M5 16a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2"/>',
};
export const dynamicParams = false;
export function generateStaticParams() {
  return Object.keys(paths).map(icon => ({icon}));
}
export async function GET(_request: Request, {params}: {params: {icon: string}}) {
  const icon = params.icon;
  if (!Object.hasOwn(paths, icon)) return new Response(null, {status: 404});
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 24 24" fill="none" stroke="${icon === 'photo.png' ? '#64706e' : '#126246'}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[icon as keyof typeof paths]}</svg>`;
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  return new Response(new Uint8Array(png), {headers: {'Content-Type': 'image/png'}});
}
