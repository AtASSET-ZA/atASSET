import type { MouseEvent as ReactMouseEvent } from 'react';

// A modal changes the hit target under the pointer, so the next click can
// arrive with detail === 1 even when it was part of a double-click.
export function guardViewClick(event: ReactMouseEvent) {
  if (event.button !== 0 || event.detail === 0) return;
  const {clientX, clientY} = event;
  const controller = new AbortController();
  const options = {capture: true, signal: controller.signal};
  const timer = window.setTimeout(clear, 450);

  function clear() {
    window.clearTimeout(timer);
    controller.abort();
  }

  function intercept(next: MouseEvent) {
    if (next.button !== 0 || (next.type === 'click' && next.detail === 0) ||
        Math.hypot(next.clientX - clientX, next.clientY - clientY) > 8) {
      clear();
      return;
    }
    next.preventDefault();
    next.stopImmediatePropagation();
    if (next.type === 'click') clear();
  }

  // Backdrops can dismiss on press, before the subsequent click fires.
  window.addEventListener('pointerdown', intercept, options);
  window.addEventListener('mousedown', intercept, options);
  window.addEventListener('click', intercept, options);
  window.addEventListener('keydown', clear, options);
  window.addEventListener('blur', clear, {signal: controller.signal});
}
