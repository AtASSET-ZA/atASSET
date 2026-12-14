const assert = require('node:assert/strict');

module.exports = async function assertRepaymentLayout(page) {
  const boxes = await page.$eval('fieldset[aria-label="Agreement terms"]', form => {
    const rect = el => el.getBoundingClientRect().toJSON();
    const estimate = form.querySelector('aside[aria-label="Estimates"]');
    return {
      form: rect(form),
      estimate: rect(estimate),
      fields: [...form.children].filter(el => el !== estimate && el.offsetWidth).slice(0, 6).map(rect),
    };
  });
  const { form, estimate, fields } = boxes;
  assert.ok(fields.length >= 2);
  for (const field of fields) {
    assert.ok(field.width >= form.width * .24, 'Repayment field collapsed');
    assert.ok(field.right <= estimate.left + 1 || field.bottom <= estimate.top + 1,
      'Repayment field covered by estimates');
  }
  assert.ok(estimate.right <= form.right + 1, 'Estimates outside repayment form');
};
