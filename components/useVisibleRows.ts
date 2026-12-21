'use client';

import { useLayoutEffect, useState } from 'react';

// Cap the existing scroll area at the end of a visual row. Leave scrolling,
// shorter lists and the dialog's own viewport constraints alone.
export function useVisibleRows(limit: number) {
  const [list, setList] = useState<HTMLElement | null>(null);

  useLayoutEffect(() => {
    if (!list || !limit) return;
    let parent = list.parentElement;
    while (parent && !/^(auto|scroll)$/.test(getComputedStyle(parent).overflowY)) {
      if (parent.getAttribute('role') === 'dialog') return;
      parent = parent.parentElement;
    }
    if (!parent || parent === document.body) return;
    const pane = parent;
    const previous = pane.style.getPropertyValue('max-height');
    const priority = pane.style.getPropertyPriority('max-height');
    const restore = () => pane.style.setProperty('max-height', previous, priority);
    const table = list.closest('table');
    const measure = () => {
      const box = pane.getBoundingClientRect();
      if (!pane.offsetHeight || !box.height) return;
      // The website canvas can be scaled. Convert rendered distances to layout pixels.
      const scale = box.height / pane.offsetHeight;
      const footer = table?.tFoot?.getBoundingClientRect().height ?? 0;
      const heights: number[] = [];
      let top = -Infinity;
      let more = false;
      for (const item of Array.from(list.children)) {
        const row = item.getBoundingClientRect();
        if (!row.height) continue;
        // Both columns of the Parts grid count as one row.
        if (row.top > top + 1) {
          if (heights.length === limit) {
            more = true;
            break;
          }
          heights.push(0);
          top = row.top;
        }
        const height = (row.bottom - box.top + footer) / scale + pane.scrollTop;
        const index = heights.length - 1;
        heights[index] = Math.max(heights[index], Math.round(height));
      }
      const cap = (height: number) => pane.style.setProperty('max-height', height + 'px', 'important');
      if (more) cap(heights[heights.length - 1]);
      else restore();
      // On a short screen, the dialog may shrink further. End at the last
      // complete row that fits without taking space from the footer.
      const available = pane.clientHeight;
      if (heights[heights.length - 1] > available + 1) {
        const fit = heights.reverse().find(height => height <= available + 1);
        if (fit) cap(fit);
      }
    };
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    // Loading and notice rows can disappear above an unchanged list.
    // Its size stays the same, but the bottom of the last visible row moves.
    const siblings = new MutationObserver(measure);
    if (list.parentElement) siblings.observe(list.parentElement, { childList: true });
    if (table) observer.observe(table);
    window.addEventListener('resize', measure);
    measure();
    return () => {
      window.removeEventListener('resize', measure);
      observer.disconnect();
      siblings.disconnect();
      restore();
    };
  }, [list, limit]);

  return setList;
}
