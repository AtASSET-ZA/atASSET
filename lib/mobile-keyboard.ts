import { currentWebsiteScale } from './website-canvas';

// Client rects are rendered pixels, while scrollTop and the overlay use canvas units.
function revealField(field: HTMLElement, viewport: VisualViewport, scale: number) {
  const label = field.closest('label');
  for (let node = field.parentElement; node; node = node.parentElement) {
    const page = node === document.scrollingElement;
    const style = getComputedStyle(node);
    if (node.scrollHeight > node.clientHeight && (page || /auto|scroll/.test(style.overflowY))) {
      const rect = node.getBoundingClientRect();
      const top = Math.max(viewport.offsetTop, page ? 0 : rect.top) + 6;
      const bottom = Math.min(viewport.offsetTop + viewport.height, page ? Infinity : rect.bottom) - 6;
      const input = field.getBoundingClientRect();
      const group = label?.getBoundingClientRect();
      const target = group && group.height <= bottom - top ? group : input;
      if (bottom > top && (target.top < top || target.bottom > bottom)) {
        const delta = target.height > bottom - top ? target.top - top : (target.top + target.bottom - top - bottom) / 2;
        // Compact fuel dialogs can be independently scaled inside the website canvas.
        const localScale = node.closest('[data-fuel-recording]') && node.offsetWidth && rect.width
          ? rect.width / node.offsetWidth : scale;
        node.scrollTop += delta / (page ? 1 : localScale);
      }
    }
    if (style.position === 'fixed') break;
  }
}

export function installMobileKeyboard() {
  const viewport = window.visualViewport;
  if (!viewport || !(navigator.maxTouchPoints || matchMedia('(pointer: coarse)').matches)) return;
  let overlay: HTMLElement | null = null;
  let frame = 0;
  let restingHeight = window.innerHeight;
  let width = window.innerWidth;

  function reset() {
    overlay?.removeAttribute('data-keyboard-open');
    overlay?.style.removeProperty('--keyboard-top');
    overlay?.style.removeProperty('--keyboard-height');
    overlay = null;
  }

  const sync = () => {
    const field = document.activeElement;
    const editing = field instanceof HTMLElement && field.matches(
      'textarea:read-write, input:read-write:not([type=checkbox],[type=radio],[type=range],[type=file],[inputmode=none]), [contenteditable=true]'
    );
    // Some keyboards resize only the visual viewport, others resize both.
    if (width !== window.innerWidth || !editing) {
      width = window.innerWidth;
      restingHeight = window.innerHeight;
    }
    const lostHeight = Math.max(restingHeight, window.innerHeight) - viewport.height * viewport.scale;
    if (!editing || lostHeight < 90) {
      reset();
      return;
    }
    const scale = currentWebsiteScale();
    const host = field.closest<HTMLElement>('[data-website-overlay]');
    if (host !== overlay) reset();
    if (host && getComputedStyle(host).position === 'fixed') {
      overlay = host;
      host.dataset.keyboardOpen = 'true';
      host.style.setProperty('--keyboard-top', viewport.offsetTop / scale + 'px');
      host.style.setProperty('--keyboard-height', viewport.height / scale + 'px');
    }
    revealField(field, viewport, scale);
  };
  const schedule = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(sync);
  };
  document.addEventListener('focusin', schedule);
  document.addEventListener('focusout', schedule);
  viewport.addEventListener('resize', schedule);
  viewport.addEventListener('scroll', schedule);
  window.addEventListener('resize', schedule);
  schedule();
  return () => {
    cancelAnimationFrame(frame);
    document.removeEventListener('focusin', schedule);
    document.removeEventListener('focusout', schedule);
    viewport.removeEventListener('resize', schedule);
    viewport.removeEventListener('scroll', schedule);
    window.removeEventListener('resize', schedule);
    reset();
  };
}
