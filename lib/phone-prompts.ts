import { WEBSITE_PREFERENCE_KEY } from './website-canvas';

const DAY = 86_400_000;
const GUIDE = WEBSITE_PREFERENCE_KEY + '.pinch-guide';
const FIRST = WEBSITE_PREFERENCE_KEY + '.first-phone-visit';
const LAST_PROMPT = WEBSITE_PREFERENCE_KEY + '.phone-prompt';
const NEXT_INSTALL = WEBSITE_PREFERENCE_KEY + '.next-install';
const workspaces = new Set([
  '/asset-register', '/asset-registers', '/fuel', '/maintenance', '/my-invoices',
  '/budgets', '/dealer-costs', '/leads', '/tracking', '/parts', '/valuations', '/annual-review',
]);

export function isInstallPage(path: string) {
  return path === '/workspace' || workspaces.has(path);
}

export function notePhoneVisit() {
  try {
    if (!localStorage.getItem(FIRST)) localStorage.setItem(FIRST, String(Date.now()));
  } catch { /* Don't offer an install when we cannot remember dismissals. */ }
}

// Share the quiet period across tabs, including links opened in a new tab.
function promptedRecently(now: number) {
  const stamp = Number(localStorage.getItem(LAST_PROMPT));
  return stamp > 0 && now - stamp < DAY;
}

export function noteZoomUsed() {
  try { localStorage.setItem(GUIDE, 'learned'); } catch { /* Optional on private devices. */ }
}

export function allowZoomGuide(path: string, replay: boolean) {
  const now = Date.now();
  try {
    const saved = localStorage.getItem(GUIDE) || sessionStorage.getItem(GUIDE);
    if (!replay) {
      if (promptedRecently(now) || saved === 'learned') return false;
      // Earlier releases wrote "seen" after the first automatic demonstration.
      const [count, last] = saved === 'seen' ? [1, 0] : (saved || '0:0').split(':').map(Number);
      if (!Number.isInteger(count) || count < 0 || !Number.isFinite(last)) return false;
      if (count >= 3 || (count > 0 && !workspaces.has(path))) return false;
      if (last && now - last < (count === 1 ? DAY : 7 * DAY)) return false;
      localStorage.setItem(GUIDE, `${count + 1}:${now}`);
    }
    localStorage.setItem(LAST_PROMPT, String(now));
  } catch { /* The host still limits automatic playback to once in memory. */ }
  return true;
}

export function canInviteInstall(now = Date.now()) {
  try {
    const first = Number(localStorage.getItem(FIRST));
    const next = Number(localStorage.getItem(NEXT_INSTALL));
    return first > 0 && now - first >= DAY && now >= next && !promptedRecently(now);
  } catch { return false; }
}

export function recordInstallInvite(notNow = false) {
  const now = Date.now();
  try {
    localStorage.setItem(LAST_PROMPT, String(now));
    localStorage.setItem(NEXT_INSTALL, String(now + (notNow ? 30 : 14) * DAY));
    return true;
  } catch { return false; }
}
