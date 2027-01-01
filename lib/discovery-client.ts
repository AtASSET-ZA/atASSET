import { discoverySource, parseDiscovery, type Milestone } from './discovery';

const key = 'atasset.discovery.v1';

// One count per milestone per referred tab. Never send a URL query, visitor ID or asset details.
export function recordDiscovery(metric: Milestone) {
  try {
    if (navigator.doNotTrack === '1' || ('globalPrivacyControl' in navigator && navigator.globalPrivacyControl)) return;
    const now = Date.now();
    const previous = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    const current = previous?.expires > now ? previous : null;
    const source = metric === 'visit'
      ? discoverySource(document.referrer, new URLSearchParams(location.search).get('utm_source'))
      : current?.source;
    const landing = metric === 'visit' ? location.pathname : current?.landing;
    const event = parseDiscovery({ source, landing, metric });
    if (!event) return;
    const done: Milestone[] = current?.source === source && current?.landing === landing ? current.done : [];
    if (done.includes(metric)) return;
    sessionStorage.setItem(key, JSON.stringify({ source, landing, done: [...done, metric], expires: now + 30 * 60_000 }));
    void fetch('/api/discovery', {
      method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true,
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(event),
    }).catch(() => {});
  } catch {
    // Browser privacy settings can disable storage. Product flows must still work.
  }
}
