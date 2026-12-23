import { useEffect, useRef, useState } from "react";

type Filters = Record<string, string | number>;

// Keep only controls and scroll offsets on this browser history entry.
// Never persist results, identities, selected assets or permissions.
export function useDiscoveryReturn<T extends Filters>(
  tab: string, filters: T, restore: (filters: T) => void,
  loading: boolean, active = true, deepLink = false,
) {
  const [ready, setReady] = useState(false);
  const pending = useRef<number | null>(null);
  const key = "discovery:" + tab;
  const serialized = JSON.stringify(filters);
  const initial = useRef({ filters, restore });
  useEffect(() => {
    if (!active) return;
    const saved = history.state?.[key];
    if (!deepLink && saved?.filters && Object.entries(initial.current.filters).every(
      ([field, value]) => typeof saved.filters[field] === typeof value
    )) {
      initial.current.restore(saved.filters);
      pending.current = saved.scroll;
    }
    setReady(true);
  }, [active, deepLink, key]);

  useEffect(() => {
    if (!active || !ready || loading) return;
    const pathname = location.pathname;
    const snapshot = JSON.parse(serialized);
    const remember = () => {
      if (location.pathname !== pathname || document.querySelector('[data-page-scroll-lock],dialog[open]')) return;
      const last = history.state?.[key];
      if (last?.scroll === window.scrollY && JSON.stringify(last.filters) === serialized) return;
      try {
        history.replaceState({ ...history.state, [key]: {
          filters: snapshot, scroll: window.scrollY,
        } }, "");
      } catch { /* Browsers can restrict history updates. Browsing still works. */ }
    };
    const frame = requestAnimationFrame(() => {
      if (pending.current != null) {
        window.scrollTo({ top: pending.current, behavior: "instant" });
        pending.current = null;
      }
      remember();
    });
    let timer: number;
    const scroll = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(remember, 120);
    };
    window.addEventListener("scroll", scroll);
    window.addEventListener("pagehide", remember);
    document.addEventListener("pointerdown", remember, true);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      window.removeEventListener("scroll", scroll);
      window.removeEventListener("pagehide", remember);
      document.removeEventListener("pointerdown", remember, true);
    };
  }, [key, active, ready, loading, serialized]);
  return ready;
}
