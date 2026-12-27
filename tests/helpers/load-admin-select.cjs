// Use the real selector for server-rendered fixtures. No popup mounts during SSR.
module.exports = load => load('components/AdminSelect.tsx', {
  './WebsitePortal': require('react-dom'),
  '../lib/website-canvas': require('./load-ts.cjs')('lib/website-canvas.ts'),
  '../app/account/friendly-select.module.css': {default:{}},
  './AdminSelect.module.css': {default:{}},
});
