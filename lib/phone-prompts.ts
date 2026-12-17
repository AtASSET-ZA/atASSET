import { WEBSITE_LANDSCAPE_BYPASS_KEY, WEBSITE_PREFERENCE_KEY } from './website-canvas';

const keys = {
  rotation: WEBSITE_LANDSCAPE_BYPASS_KEY,
  guide: WEBSITE_PREFERENCE_KEY + '.session-guide',
  install: WEBSITE_PREFERENCE_KEY + '.session-install',
};

// Use per-document memory only when the browser blocks session storage.
const fallback = new Set<string>();
export function hasShown(prompt: keyof typeof keys) {
  const key = keys[prompt];
  try { return sessionStorage.getItem(key) === 'shown'; }
  catch { return fallback.has(key); }
}

export function markShown(prompt: keyof typeof keys) {
  const key = keys[prompt];
  try { sessionStorage.setItem(key, 'shown'); }
  catch { fallback.add(key); }
}

// Keep the original deadline through navigation, rotation and temporary dialogs.
const guideEnd = WEBSITE_PREFERENCE_KEY + '.guide-ended';
let lastEnd = 0;
export function noteGuideEnded(now = Date.now()) {
  lastEnd = now;
  try { sessionStorage.setItem(guideEnd, String(now)); } catch { /* In-memory fallback. */ }
}

export function installDelay(now = Date.now()) {
  let ended = lastEnd;
  try { ended = Number(sessionStorage.getItem(guideEnd)); } catch { /* Use lastEnd. */ }
  if (!ended || ended > now) {
    noteGuideEnded(now);
    return 5000;
  }
  return Math.max(0, ended + 5000 - now);
}

const installPages = new Set([
  '/', '/workspace', '/asset-register', '/asset-registers', '/fuel', '/maintenance', '/my-invoices',
  '/budgets', '/dealer-costs', '/leads', '/tracking', '/parts', '/valuations', '/annual-review',
]);

export function isInstallPage(path: string) {
  return installPages.has(path);
}
