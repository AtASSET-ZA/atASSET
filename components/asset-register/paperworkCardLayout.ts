'use client';

import {createContext, useLayoutEffect, useRef} from 'react';

// Choice dialogs are portalled outside the paperwork panel.
export const PaperworkCardContext = createContext(false);

// Register paperwork overviews place their live guidance in the asset modal header.
export const PaperworkHeaderContext = createContext<HTMLDivElement | null>(null);

// Keep the dialog's native scroll area and fixed footer. Measure in layout pixels
// so browser zoom and the website canvas scale don't change the row count twice.
export function useWholePaperworkRows(enabled = true) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const grid = ref.current;
    const dialog = grid?.closest('[role="dialog"]');
    if (!enabled || !grid || !dialog) return;
    const body = Array.from(dialog.children).find(child => child.contains(grid));
    if (!(body instanceof HTMLElement)) return;

    const properties = ['max-height', 'scroll-padding-block', 'scroll-snap-type', 'margin-block'];
    const original = properties.map(key => [key, body.style.getPropertyValue(key), body.style.getPropertyPriority(key)]);
    const reset = () => {
      grid.style.removeProperty('margin-block');
      original.forEach(([key, value, priority]) => body.style.setProperty(key, value, priority));
    };
    const measure = () => {
      const position = body.scrollTop;
      reset();
      const available = body.clientHeight;
      const total = body.scrollHeight;
      if (total <= available + 1 || !grid.offsetHeight || grid.nextElementSibling?.matches('[role="alert"]')) return;
      const gap = parseFloat(getComputedStyle(grid).rowGap);
      const first = grid.firstElementChild;
      if (!(first instanceof HTMLElement) || !first.offsetHeight) return;
      const rows = Math.round((grid.offsetHeight + gap) / (first.offsetHeight + gap));
      const step = (grid.offsetHeight + gap) / rows;
      const hidden = Math.ceil((total - available - 0.5) / step);
      if (hidden >= rows) return;

      const scale = grid.getBoundingClientRect().height / grid.offsetHeight;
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
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    for (const child of dialog.children) if (child !== body) observer.observe(child);
    if (dialog.parentElement) observer.observe(dialog.parentElement);
    window.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('resize', measure);
      reset();
    };
  }, [enabled]);
  return ref;
}
