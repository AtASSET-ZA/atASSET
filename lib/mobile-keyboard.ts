import { currentWebsiteScale, WEBSITE_PHONE_SHORT_SIDE_MAX } from './website-canvas';

const editable = 'textarea:read-write, input:read-write:not([type=checkbox],[type=radio],[type=range],[type=file],[type=color],[type=date],[type=time],[type=month],[type=week],[type=datetime-local],[inputmode=none]), [contenteditable=true]';
const modalSelector = '[data-website-overlay],dialog[open],[role=dialog],[role=alertdialog]';

// Some WebKit versions return unzoomed client rects inside a CSS-zoomed
// canvas. Calibrate against the known layout width, without user-agent checks.
function rectFactor(field: HTMLElement, scale: number) {
  const canvas = field.closest<HTMLElement>('[data-website-canvas]');
  if (!canvas || scale === 1) return 1;
  const width = canvas.getBoundingClientRect().width;
  return width && canvas.offsetWidth ? scale * canvas.offsetWidth / width : 1;
}

function revealField(field: HTMLElement, viewport: VisualViewport, factor: number) {
  const label = field.closest('label');
  for (let node = field.parentElement; node; node = node.parentElement) {
    const page = node === document.scrollingElement;
    const style = getComputedStyle(node);
    const rect = node.getBoundingClientRect();
    if (node.scrollHeight > node.clientHeight && (page || /auto|scroll/.test(style.overflowY))) {
      const top = Math.max(viewport.offsetTop / factor, page ? 0 : rect.top) + 5;
      const bottom = Math.min((viewport.offsetTop + viewport.height) / factor, page ? Infinity : rect.bottom) - 5;
      const input = field.getBoundingClientRect();
      const group = label?.getBoundingClientRect();
      // An inline label may be shorter than its control.
      const bounds = group && { top: Math.min(group.top, input.top), bottom: Math.max(group.bottom, input.bottom) };
      const target = bounds && bounds.bottom - bounds.top <= bottom - top ? bounds : input;
      if (bottom > top && (target.top < top || target.bottom > bottom)) {
        const delta = target.bottom - target.top > bottom - top ? target.top - top : (target.top + target.bottom - top - bottom) / 2;
        const scale = page ? 1 / factor : node.offsetWidth ? rect.width / node.offsetWidth : 1;
        if (scale) node.scrollBy({ top: delta / scale, behavior: 'instant' });
      }
    }
    if (style.position === 'fixed') break;
  }
}

export function installMobileKeyboard() {
  const viewport = window.visualViewport;
  if (!viewport || !(navigator.maxTouchPoints || matchMedia('(pointer: coarse)').matches)) return;
  const root = document.documentElement;
  const phone = () => Math.min(screen.width || innerWidth, screen.height || innerHeight) <= WEBSITE_PHONE_SHORT_SIDE_MAX;
  let overlay: HTMLElement | null = null;
  let frame = 0;
  let restingHeight = window.innerHeight;
  let width = window.innerWidth;
  let settleTimer = 0;

  function reset() {
    overlay?.removeAttribute('data-keyboard-open');
    overlay?.style.removeProperty('--keyboard-top');
    overlay?.style.removeProperty('--keyboard-height');
    overlay?.style.removeProperty('--website-rest-height');
    overlay = null;
  }
  function release() {
    if (!root.hasAttribute('data-phone-editing')) return;
    delete root.dataset.phoneEditing;
    window.dispatchEvent(new Event('aim4price:keyboard-settled'));
  }
  function rememberHeight() {
    if (phone() && !root.hasAttribute('data-phone-editing')) {
      root.dataset.phoneEditing = String(restingHeight);
    }
  }
  const sync = () => {
    const element = document.activeElement;
    const field = element instanceof HTMLElement && element.matches(editable) ? element : null;
    // QR access is mounted on the document, outside the scaled workspace.
    const scanDialog = field?.closest<HTMLElement>('[data-scan-reading], [data-scan-problem]');
    const scale = scanDialog ? Number(scanDialog.style.getPropertyValue('zoom')) || 1
      : field?.closest('[data-tank-access]') ? 1 : currentWebsiteScale();
    const rotated = Math.abs(width - window.innerWidth) > 40;
    if (field || rotated) window.clearTimeout(settleTimer);
    if (rotated || (!field && !root.hasAttribute('data-phone-editing'))) {
      width = window.innerWidth;
      restingHeight = window.innerHeight;
      if (rotated) release();
    }
    if (!field) {
      reset();
      // Blur often precedes the last keyboard resize. Don't briefly re-page
      // lists in the shrinking window or reset the next field's baseline.
      if (root.hasAttribute('data-phone-editing') && window.innerHeight < restingHeight - 60) {
        window.clearTimeout(settleTimer);
        settleTimer = window.setTimeout(() => {
          restingHeight = window.innerHeight;
          release();
        }, 400);
      } else {
        window.clearTimeout(settleTimer);
        restingHeight = window.innerHeight;
        release();
      }
      return;
    }
    rememberHeight();
    const lostHeight = Math.max(restingHeight, window.innerHeight) - viewport.height * (viewport.scale || 1);
    if (lostHeight < 80) {
      reset();
      return;
    }
    const host = field.closest<HTMLElement>('[data-website-overlay]') ?? field.closest<HTMLElement>(modalSelector);
    if (host !== overlay) reset();
    if (host && getComputedStyle(host).position === 'fixed') {
      overlay = host;
      host.dataset.keyboardOpen = 'true';
      host.style.setProperty('--keyboard-top', viewport.offsetTop / scale + 'px');
      host.style.setProperty('--keyboard-height', Math.max(1, viewport.height) / scale + 'px');
      host.style.setProperty('--website-rest-height', restingHeight / scale + 'px');
    }
    revealField(field, viewport, rectFactor(field, scale));
  };
  const schedule = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(sync);
  };
  const focus = (event: FocusEvent) => {
    if (event.target instanceof HTMLElement && event.target.matches(editable)) rememberHeight();
    schedule();
  };
  // Validation and step changes can move the active field without resizing
  // the keyboard. Recheck its bounds after React updates the scan form.
  const onScanInput = (event: Event) => {
    if (location.pathname.startsWith('/scan/') || location.pathname.startsWith('/fuel-scan/') ||
        (event.target instanceof HTMLElement && event.target.closest('[data-tank-access]'))) schedule();
  };
  document.addEventListener('input', onScanInput);
  document.addEventListener('focusin', focus);
  document.addEventListener('focusout', schedule);
  viewport.addEventListener('resize', schedule);
  viewport.addEventListener('scroll', schedule);
  window.addEventListener('resize', schedule);
  window.addEventListener('aim4price:canvas-geometry', schedule);
  schedule();
  return () => {
    cancelAnimationFrame(frame);
    window.clearTimeout(settleTimer);
    document.removeEventListener('input', onScanInput);
    document.removeEventListener('focusin', focus);
    document.removeEventListener('focusout', schedule);
    viewport.removeEventListener('resize', schedule);
    viewport.removeEventListener('scroll', schedule);
    window.removeEventListener('resize', schedule);
    window.removeEventListener('aim4price:canvas-geometry', schedule);
    reset();
    release();
  };
}
