const test = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const load = require('./helpers/load-ts.cjs');
const { marketplacePreview } = load('lib/marketplace-preview.ts', { sharp: { default: sharp } });
const { marketplacePhoto } = load('lib/marketplace-photo.ts');

test('external and signed original URLs are unchanged', () => {
  const src = '/api/asset-register/uploads/demo';
  assert.equal(marketplacePhoto(src, 'card'), src + '?marketplace=card');
  for (const url of [src + '?share=1', 'https://example.org' + src, 'data:image/png;base64,AAAA']) {
    assert.equal(marketplacePhoto(url, 'thumb'), url);
  }
});

test('previews compress, deduplicate concurrent reads and cache separately by size', async () => {
  let reads = 0;
  const data = await sharp({create:{width:1600,height:1200,channels:3,background:'green'}}).png().toBuffer();
  const read = async () => { reads++; return { data, mimeType: 'image/png' }; };
  for (const [size, width] of [['card',640],['thumb',224],['gallery',1280]]) {
    const get = () => marketplacePreview('demo',size,read);
    const [first, second] = await Promise.all([get(),get()]);
    assert.equal(first,second);
    assert.equal(await get(),first);
    assert.equal(first.mimeType,'image/webp');
    assert.ok(first.data.length < data.length);
    assert.equal((await sharp(first.data).metadata()).width,width);
  }
  assert.equal(await marketplacePreview('demo','unknown',read),null);
  assert.equal(reads,3);
  assert.equal(await marketplacePreview('doc','card',async()=>({data,mimeType:'application/pdf'})),null);
});
