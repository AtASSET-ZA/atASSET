import { useEffect, useLayoutEffect, useRef } from 'react';
import { websiteLayoutHeight } from '../lib/website-canvas';
import { attachHomeStoryScroll, homeStoryFits } from '../lib/home-story-scroll';

type Direction = -1 | 1;
type Navigation = {
  steps: string[];
  index: number;
  previous?: string;
  navigate: (target: string, options: { back?: boolean; scrolling?: boolean }) => void;
};

function isBlocked(home: HTMLElement) {
  return document.querySelector('footer[data-modal-blocked], dialog[open], [data-page-scroll-lock], #header-account-menu, header [aria-expanded="true"]') ||
    home.closest('[inert], [data-phone-pan]') || (window.visualViewport?.scale ?? 1) > 1.01;
}

// Only the current branch owns scroll distance. The native scrollbar can move
// through it, but never chooses an audience, package, or registration option.
export function useHomeScroll(navigation: Navigation) {
  const home = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const active = useRef(navigation);
  const stride = useRef(0);
  const dragging = useRef(false);

  useLayoutEffect(() => {
    active.current = navigation;
  });

  const { steps, index } = navigation;
  useLayoutEffect(() => {
    const surface = home.current!;
    const spacer = rail.current!;
    let pending: MutationObserver | undefined;
    let frame: number | undefined;
    // Zoom and preview dialogs can temporarily lock the document. Realign
    // after the dialog has restored the previous document scroll position.
    function afterUnlock() {
      if (isBlocked(surface)) return;
      pending?.disconnect();
      pending = undefined;
      frame = requestAnimationFrame(() => align(false));
    }
    function align(resize: boolean) {
      const rect = surface.getBoundingClientRect();
      const scale = rect.width / surface.offsetWidth;
      const height = Math.round(websiteLayoutHeight());
      const fits = steps.length > 1 && scale > 0 &&
        homeStoryFits(surface, rect, height, document.documentElement.clientWidth);
      const distance = fits ? height : 0;
      const length = fits ? (steps.length - 1) * height / scale : 0;
      if (resize && distance === stride.current && Math.abs(spacer.offsetHeight - length) < 1) return;
      if (frame !== undefined) cancelAnimationFrame(frame);
      // Loading prices can expand a short package screen beyond the viewport.
      // The browser's scroll anchoring shift is not a visit below the tour.
      const loadingPackages = !fits && steps[index]?.endsWith('-packages');
      const pastEnd = resize && stride.current && !loadingPackages && index === steps.length - 1
        ? Math.max(0, window.scrollY - stride.current * index) : 0;
      stride.current = distance;
      surface.toggleAttribute('data-scroll-track', fits);
      spacer.style.height = length + 'px';
      if (distance && isBlocked(surface)) {
        if (!pending) {
          pending = new MutationObserver(afterUnlock);
          pending.observe(document.body, {
            subtree: true, childList: true, attributes: true,
            attributeFilter: ['inert', 'open', 'data-modal-blocked', 'aria-expanded', 'data-page-scroll-lock'],
          });
        }
      } else if (!dragging.current) {
        // Discard the former slide offset when zoom removes the scroll track.
        const top = distance * index + pastEnd;
        window.scrollTo({ top, behavior: 'instant' });
        // On a phone the parent sets the canvas height after this layout
        // effect. A deep link can be clamped to the old, shorter document.
        // Finish positioning before interpreting that scroll as a drag.
        if (distance && window.scrollY < top - 1) {
          stride.current = 0;
          frame = requestAnimationFrame(() => {
            stride.current = distance;
            window.scrollTo({ top, behavior: 'instant' });
          });
        }
      }
      dragging.current = false;
    }
    align(false);
    const observer = new ResizeObserver(() => align(true));
    observer.observe(surface);
    const resize = () => align(true);
    window.addEventListener('resize', resize);
    return () => {
      observer.disconnect();
      pending?.disconnect();
      if (frame !== undefined) cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
    };
  }, [steps, index]);

  useEffect(() => {
    const surface = home.current!;
    // This journey positions each step on its own scroll track. Native history
    // restoration can scroll again to #choose-role or #service-providers while
    // the section animates, hiding Back and the heading behind the header.
    const restoration = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    const target = (direction: Direction) => {
      const { steps, index, previous } = active.current;
      return direction === 1 ? steps[index + 1] : previous;
    };
    const canStep = (direction: Direction) => {
      if (!target(direction) || isBlocked(surface)) return false;
      // At larger zooms the user needs both axes to read the current panel.
      if (!stride.current && surface.closest('[data-magnified]')) return false;
      const rect = surface.getBoundingClientRect();
      return direction < 0 ? rect.top >= -2 : stride.current > 0 || rect.bottom <= websiteLayoutHeight() + 2;
    };
    const advance = (direction: Direction) => {
      const next = target(direction);
      if (next) active.current.navigate(next, { back: direction < 0 });
    };
    // Keep a single wheel listener so a trackpad's momentum cannot skip cards.
    const detach = attachHomeStoryScroll(surface, canStep, advance, () => true);
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) return;
      const direction = event.key === 'ArrowDown' || event.key === 'PageDown' ? 1 :
        event.key === 'ArrowUp' || event.key === 'PageUp' ? -1 : 0;
      if (!direction) return;
      // Preview dialogs return focus to their opener in every audience's tour.
      const target = event.target;
      if (target !== document.body && target !== document.documentElement) {
        if (!(target instanceof Element) || !surface.contains(target)) return;
        const tourControl = target.matches('a, button') &&
          target.closest('[data-home-step]:has(> nav), [data-home-step^="owner-"]');
        if (!tourControl && !target.matches('h1, [data-home-step]')) return;
      }
      if (!canStep(direction)) return;
      event.preventDefault();
      if (!event.repeat) advance(direction);
    };
    let pendingScroll: number | undefined;
    const readPosition = () => {
      if (!stride.current || isBlocked(surface)) return;
      const { steps, index, navigate } = active.current;
      const position = Math.max(0, Math.min(steps.length - 1, Math.round(window.scrollY / stride.current)));
      if (position === index) return;
      // Keep the thumb under the pointer when the new step renders.
      dragging.current = true;
      navigate(steps[position], { scrolling: true });
    };
    const onScroll = () => {
      // A drag across several Owner previews should record just its destination.
      window.clearTimeout(pendingScroll);
      if (active.current.steps[0]?.startsWith('owner-')) {
        pendingScroll = window.setTimeout(readPosition, 120);
      } else readPosition();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.history.scrollRestoration = restoration;
      window.clearTimeout(pendingScroll);
      detach();
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);
  return { home, rail };
}
