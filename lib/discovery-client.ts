import { discoverySource, parseDiscovery, type Milestone } from './discovery';

const key = 'atasset.discovery.v1';
const windowMs = 30 * 60_000;

function permitted() {
  return navigator.doNotTrack !== '1' && !('globalPrivacyControl' in navigator && navigator.globalPrivacyControl);
}

function recent() {
  const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null');
  return saved?.expires > Date.now() && Array.isArray(saved.done) ? saved : null;
}

// Only pass a recognised source and public landing group to the account creation hook.
export function signupDiscovery() {
  try {
    if (!permitted()) return;
    const saved = recent();
    const visit = parseDiscovery({ ...saved, metric: 'visit' });
    if (visit) return { source: visit.source, landing: visit.landing };
  } catch { /* Storage may be disabled. */ }
}

export function recordDiscovery(metric: Milestone) {
  try {
    if (!permitted()) { sessionStorage.removeItem(key); return; }
    const current = recent();
    const params = new URLSearchParams(location.search);
    const source = metric === 'visit'
      ? discoverySource(document.referrer, params.get('utm_source'), params)
      : current?.source;
    if (metric === 'visit' && !source && (document.referrer && new URL(document.referrer).origin !== location.origin
      || params.has('utm_source') || params.has('gclid'))) sessionStorage.removeItem(key);
    const landing = metric === 'visit' ? location.pathname : current?.landing;
    const event = parseDiscovery({ source, landing, metric });
    if (!event) return;
    const done: Milestone[] = current?.source === source && current?.landing === landing ? current.done : [];
    if (done.includes(metric)) return;
    sessionStorage.setItem(key, JSON.stringify({ source, landing, done: [...done, metric], expires: Date.now() + windowMs }));
    void fetch('/api/discovery', {
      method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true,
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(event),
    }).catch(() => {});
  } catch { /* Analytics must never block a product action. */ }
}
