'use client';

import {useLayoutEffect, useRef, type HTMLAttributes} from 'react';
import styles from './WholeRowGrid.module.css';

export default function WholeRowGrid({className, ...props}: HTMLAttributes<HTMLDivElement>) {
  const ref = useWholeMenuRows();
  return <div {...props} ref={ref} className={`${className || ''} ${styles.menu}`} />;
}

function pulseScrollbar(scroller: HTMLElement, dialog: HTMLElement) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (reduced.matches || !scroller.animate) return () => {};
  const css = getComputedStyle(scroller);
  const thumb = css.getPropertyValue('--modal-scrollbar-thumb').trim() || '#648e7d';
  const gutter = scroller.offsetWidth - scroller.clientWidth
    - parseFloat(css.borderLeftWidth) - parseFloat(css.borderRightWidth);
  // Touch devices and some dialogs hide native scrollbars. Use an inset
  // indicator there without reserving space or intercepting a gesture.
  const hidden = gutter < 2;
  const rest = hidden ? 'transparent' : thumb;
  // Two one-second beats per colour, returning to rest between peaks.
  const colours = ['#dc2626', '#ea730c', '#159454'];
  const frames: Keyframe[] = [rest, ...colours.flatMap(peak => [peak, rest, peak, rest])].map(colour => ({
    easing: 'ease-in-out',
    ...(hidden ? {boxShadow: `inset -4px 0 ${colour}`} : {'--modal-scrollbar-thumb': colour}),
  }));
  const animation = scroller.animate(frames, {duration: 6000});
  const controller = new AbortController();
  const options = {signal: controller.signal, passive: true, capture: true};
  const stop = () => {
    controller.abort();
    animation.cancel();
  };
  for (const event of ['pointerdown', 'touchstart', 'wheel', 'keydown', 'click']) {
    dialog.addEventListener(event, stop, options);
  }
  scroller.addEventListener('scrollbarpress', stop, options);
  scroller.addEventListener('scroll', stop, options);
  reduced.addEventListener('change', stop, options);
  animation.onfinish = () => controller.abort();
  return stop;
}

// Keep the dialog's native scroll area and fixed footer. Measure in layout pixels
// so browser zoom and the website canvas scale don't change the row count twice.
export function useWholeMenuRows(enabled = true) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const grid = ref.current;
    const dialog = grid?.closest<HTMLElement>('[role="dialog"],dialog');
    if (!enabled || !grid || !dialog) return;
    const content = Array.from(dialog.children).find(child => child.contains(grid));
    if (!(content instanceof HTMLElement)) return;
    // Some menus scroll inside a fixed header/footer, others scroll the
    // entire dialog. Also support grids with their own scroll area.
    const scrolls = (el: HTMLElement) => ['auto','scroll'].includes(getComputedStyle(el).overflowY);
    const body = scrolls(grid) ? grid : scrolls(content) ? content : dialog;
    // Sibling summaries, warnings and draft actions must stay outside the snap area.
    const fitGrid = grid.hasAttribute('data-fit-grid');
    const scrollGrid = fitGrid || body === grid || body === dialog;

    const properties = ['max-height', 'scroll-padding-block', 'scroll-snap-type', 'margin-block'];
    const original = properties.map(key => [key, body.style.getPropertyValue(key), body.style.getPropertyPriority(key)]);
    const reset = () => {
      grid.removeAttribute('data-scroll-rows');
      for (const name of ['--menu-height','--menu-row','--menu-inset','margin-block']) grid.style.removeProperty(name);
      original.forEach(([key, value, priority]) => body.style.setProperty(key, value, priority));
    };
    const fitRows = () => {
      const scroller = scrollGrid ? grid : body;
      const position = scroller.scrollTop;
      reset();
      const available = body.clientHeight;
      const total = body.scrollHeight;
      if (total <= available + 1 || !grid.offsetHeight || (!fitGrid && grid.nextElementSibling?.matches('[role="alert"]'))) return;
      const layout = getComputedStyle(grid);
      if (layout.display !== 'grid') return;
      const gap = parseFloat(layout.rowGap);
      const first = grid.firstElementChild;
      if (!(first instanceof HTMLElement) || !first.offsetHeight || !Number.isFinite(gap)) return;
      const tracks = layout.gridTemplateRows.split(' ').map(parseFloat);
      if (tracks.length < 2 || !tracks.every(Number.isFinite)) return;
      let step = Math.max(...tracks) + gap;

      if (scrollGrid) {
        // Reserve the space occupied by search, warnings, header and footer.
        // Equal tracks stay at their natural size even with a height limit.
        const inset = Math.min(6, gap / 2);
        // Measure again at the actual scrolling width. A gutter can change the
        // number of columns or wrap a title onto another line.
        if (fitGrid) {
          grid.setAttribute('data-scroll-rows','');
          grid.style.setProperty('--menu-inset', inset + 'px');
          grid.style.setProperty('--menu-row','1fr');
          grid.style.setProperty('--menu-height','none');
          const rows = getComputedStyle(grid).gridTemplateRows.split(' ').map(parseFloat);
          if (rows.every(Number.isFinite)) step = Math.max(...rows) + gap;
        }
        const room = body === grid ? available : grid.offsetHeight - (body.scrollHeight - body.clientHeight);
        const count = Math.floor((room + gap - 2 * inset) / step);
        if (count < 1) {reset(); return;}
        grid.style.setProperty('--menu-row', (step - gap) + 'px');
        grid.style.setProperty('--menu-inset', inset + 'px');
        grid.style.setProperty('--menu-height', Math.round(count * step - gap + 2 * inset) + 'px');
        grid.setAttribute('data-scroll-rows', '');
        grid.scrollTop = position;
        return;
      }

      const hidden = Math.ceil((total - available - 0.5) / step);
      if (hidden >= tracks.length) return;
      const scale = grid.getBoundingClientRect().height / grid.offsetHeight;
      if (!scale) return;
      const top = Math.round((grid.getBoundingClientRect().top - body.getBoundingClientRect().top) / scale + body.scrollTop);
      const bottom = total - grid.offsetHeight - top;
      // Keep extra content (e.g. a validation message) reachable without snapping.
      if (top < 0 || bottom < 0 || top > step / 2 || bottom > step / 2) return;
      // Move excess padding outside the scrollport so adjacent rows cannot
      // peek through the gap, without clipping the scrollbar or focus outline.
      const inset = Math.min(top, bottom, gap / 2);
      body.style.setProperty('margin-block', `${top - inset}px ${bottom - inset}px`, 'important');
      grid.style.marginBlock = `${inset - top}px ${inset - bottom}px`;
      const height = grid.offsetHeight - hidden * step + 2 * inset;
      body.style.setProperty('max-height', Math.round(height + body.offsetHeight - body.clientHeight) + 'px', 'important');
      body.style.scrollPaddingBlock = inset + 'px';
      body.style.scrollSnapType = 'y mandatory';
      body.scrollTop = position;
    };
    // Re-measuring on resize or text changes must not restart the cue.
    let stopPulse: (() => void) | undefined;
    const measure = () => {
      fitRows();
      const scroller = grid.hasAttribute('data-scroll-rows') ? grid : body;
      if (!scroller.clientHeight || scroller.scrollHeight <= scroller.clientHeight + 1) {
        stopPulse?.();
      } else if (!stopPulse && scroller.scrollTop === 0 && scrolls(scroller)) {
        stopPulse = pulseScrollbar(scroller, dialog);
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    const changes = new MutationObserver(measure);
    changes.observe(content, {childList: true, subtree: true, characterData: true});
    for (const child of dialog.children) if (child !== content) observer.observe(child);
    if (dialog.parentElement) observer.observe(dialog.parentElement);
    window.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('resize', measure);
    return () => {
      stopPulse?.();
      observer.disconnect();
      changes.disconnect();
      window.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('resize', measure);
      reset();
    };
  }, [enabled]);
  return ref;
}
