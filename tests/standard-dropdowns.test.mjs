import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

test('app dropdowns use custom menus with a single hidden form control implementation', () => {
  const native = [];
  for (const root of ['app', 'components']) {
    for (const path of readdirSync(root, {recursive: true})) {
      if (!/\.[jt]sx?$/.test(path)) continue;
      const file = root + '/' + path.replaceAll('\\', '/');
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(/<(select|datalist)\b/g)) native.push([file, match[1]]);
    }
  }
  assert.deepEqual(native, [['components/AdminSelect.tsx', 'select']]);
  assert.match(readFileSync('components/AdminSelect.tsx', 'utf8'), /<select\b[^>]*\bhidden\b/);
});
