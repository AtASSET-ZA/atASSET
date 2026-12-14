const assert = require('node:assert/strict');

// Exercise the existing dialog scroll area at the first, middle and last rows.
module.exports = async function assertPaperworkRows(page, kind, width, height, expected) {
  await page.setViewport({width, height});
  const selector = '[data-' + kind + '-overview]';
  await page.waitForFunction((selector, expected) => {
    const grid = document.querySelector(selector)?.lastElementChild;
    const dialog = grid?.closest('[role=dialog]');
    if (!dialog) return false;
    const body = [...dialog.children].find(child => child.contains(grid));
    const rect = body.getBoundingClientRect();
    const visible = [...grid.children].map(el => el.getBoundingClientRect())
      .filter(card => card.bottom > rect.top + 1 && card.top < rect.bottom - 1);
    return visible.length && visible.every(card => card.top >= rect.top - 1 && card.bottom <= rect.bottom + 1)
      && (expected ? new Set(visible.map(card => Math.round(card.top))).size === expected : body.scrollHeight > body.clientHeight);
  }, {timeout:5000}, selector, expected);
  const result = await page.$eval(selector, overview => {
    const grid = overview.lastElementChild;
    const dialog = overview.closest('[role=dialog]');
    const body = [...dialog.children].find(child => child.contains(grid));
    const bounds = body.getBoundingClientRect();
    const footer = dialog.lastElementChild;
    const before = footer.getBoundingClientRect();
    for (const target of [0, body.scrollHeight * 0.35, body.scrollHeight]) {
      body.scrollTop = target;
      for (const card of grid.children) {
        const {top,bottom} = card.getBoundingClientRect();
        if (bottom <= bounds.top + 1 || top >= bounds.bottom - 1) continue;
        if (top < bounds.top - 1 || bottom > bounds.bottom + 1) return 'Partial row at ' + target;
      }
    }
    if (grid.lastElementChild.getBoundingClientRect().bottom > bounds.bottom + 1) return 'Last row unreachable';
    body.scrollTop = 0;
    if (before.bottom > innerHeight + 1 || before.top !== footer.getBoundingClientRect().top) return 'Footer moved or clipped';
    return null;
  });
  assert.equal(result, null, kind + ' at ' + width + 'x' + height + ': ' + result);
};
