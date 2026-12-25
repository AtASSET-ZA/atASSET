import { useEffect, useRef } from 'react';

/** CSS owns eligibility (including reduced motion). Run one existing pulse at a time. */
export function useValueGuidance(enabled: boolean) {
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    const page = root.current;
    if (!page || !enabled) return;
    let active: CSSAnimation | undefined;
    let frame = 0;
    const target = (animation: CSSAnimation) => (animation.effect as KeyframeEffect).target as HTMLElement;
    const stop = () => {
      if (!active) return;
      target(active).style.removeProperty('--guide-state');
      if (active.playState !== 'idle') active.currentTime = 0;
      active = undefined;
    };
    const sync = (advance = false) => {
      const dialogs = page.querySelectorAll<HTMLElement>('dialog[open], [role="dialog"][aria-modal="true"]');
      const scope = Array.from(dialogs).reverse().find(el => el.getClientRects().length) ?? page;
      const queue = scope.getAnimations({ subtree: true }).filter((item): item is CSSAnimation =>
        item instanceof CSSAnimation && /valueGuide|sliderGuide/.test(item.animationName));
      const index = active ? queue.indexOf(active) : -1;
      if (index >= 0 && !advance) return;
      stop();
      active = queue[index + 1] ?? queue[0];
      if (active) {
        // Keep playback CSS-controlled so hover and reduced motion can cancel it.
        target(active).style.setProperty('--guide-state', 'running');
        active.playbackRate = queue.length > 1 ? 2.5 : 1;
      }
    };
    const refresh = () => {
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; sync(); });
    };
    const next = (event: AnimationEvent) => {
      if (active && event.animationName === active.animationName &&
          target(active) === event.target) sync(true);
    };
    page.style.setProperty('--guide-state', 'paused');
    const observer = new MutationObserver(refresh);
    observer.observe(page, { childList: true, subtree: true, attributes: true,
      attributeFilter: ['class', 'open', 'disabled', 'aria-pressed', 'data-result-pulse'] });
    page.addEventListener('animationiteration', next);
    const events = ['pointerover', 'pointerout', 'focusin', 'focusout', 'input', 'animationcancel'];
    events.forEach(name => page.addEventListener(name, refresh));
    const motion = matchMedia('(prefers-reduced-motion: no-preference) and (forced-colors: none)');
    motion.addEventListener('change', refresh);
    sync();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      page.removeEventListener('animationiteration', next);
      events.forEach(name => page.removeEventListener(name, refresh));
      motion.removeEventListener('change', refresh);
      stop();
      page.style.removeProperty('--guide-state');
    };
  }, [enabled]);
  return root;
}
