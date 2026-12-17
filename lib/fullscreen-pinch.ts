import {
  calculateWebsiteScale, clampManualWebsiteScale, currentWebsiteScale,
  type WebsitePreference,
} from './website-canvas';

function fingers(touches: TouchList) {
  const a = touches[0], b = touches[1];
  return {
    x: (a.clientX + b.clientX) / 2,
    y: (a.clientY + b.clientY) / 2,
    distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
  };
}

// A modal <dialog> is in the browser's top layer, outside the backdrop
// scroller. Move only the part that extends past the edges of the screen.
const dialogOffsets = new WeakMap<HTMLDialogElement, {x: number; y: number}>();
function panDialog(dialog: HTMLDialogElement, dx: number, dy: number, scale: number) {
  const previous = dialogOffsets.get(dialog) ?? { x: 0, y: 0 };
  const rect = dialog.getBoundingClientRect();
  const root = document.documentElement;
  const offset = (start: number, length: number, available: number, delta: number, old: number) =>
    length <= available ? 0 : old + (Math.max(available - length, Math.min(0, start + delta)) - start) / scale;
  const x = offset(rect.left, rect.width, root.clientWidth, dx, previous.x);
  const y = offset(rect.top, rect.height, root.clientHeight, dy, previous.y);
  if (!x && !y) {
    if (dialogOffsets.delete(dialog)) dialog.style.removeProperty('translate');
    return;
  }
  dialogOffsets.set(dialog, { x, y });
  dialog.style.translate = `${x}px ${y}px`;
}

// Fixed overlays scroll independently of the document. Follow the content
// between the fingers, even when the dialog is centred at its original size.
function anchorAt(point: ReturnType<typeof fingers>, canvas: HTMLElement) {
  const hit = document.elementFromPoint(point.x, point.y);
  const overlay = hit?.closest<HTMLElement>('[data-website-overlay],dialog[open]');
  const surface = overlay?.querySelector<HTMLElement>('[role="dialog"],[role="alertdialog"]')
    ?? overlay?.firstElementChild ?? overlay ?? canvas;
  const anchor = hit && surface.contains(hit) ? hit : surface;
  const start = anchor.getBoundingClientRect();
  const scale = currentWebsiteScale();
  const offsetX = (point.x - start.left) / scale;
  const offsetY = (point.y - start.top) / scale;
  return (target: ReturnType<typeof fingers>, next: number) => {
    if (!anchor.isConnected) return;
    const rect = anchor.getBoundingClientRect();
    const dx = rect.left + offsetX * next - target.x;
    const dy = rect.top + offsetY * next - target.y;
    if (overlay instanceof HTMLDialogElement && !overlay.hasAttribute('data-website-overlay')) {
      panDialog(overlay, -dx, -dy, next);
    } else if (overlay) {
      overlay.scrollBy({ left: dx / next, top: dy / next, behavior: 'instant' });
    } else if (!document.fullscreenElement && canvas.parentElement?.hasAttribute('data-phone-pan')) {
      canvas.parentElement.scrollBy({ left: dx, behavior: 'instant' });
      window.scrollBy({ top: dy, behavior: 'instant' });
    } else {
      window.scrollBy({ left: dx, top: dy, behavior: 'instant' });
    }
  };
}

// Only reading surfaces accept a double tap. Never take a second tap away
// from a form, an existing control, a map or a selectable editor.
function installReadingTaps(canvas: HTMLElement, commit: (value: WebsitePreference) => void) {
  type Tap = { x: number; y: number; time: number; element: Element };
  let first: Tap | undefined;
  let down: Tap | undefined;
  function clear() { first = down = undefined; }
  function start(event: TouchEvent) {
    const element = event.target;
    if (event.touches.length !== 1 || event.defaultPrevented || !(element instanceof Element)
      || !canvas.contains(element) || !element.closest('main,article,table,[role="table"],[role="grid"]')
      || element.closest('a,button,label,summary,select,input,textarea,form,[contenteditable],[tabindex],[onclick],[draggable=true],'
        + '[role="button"],[role="link"],[role="menuitem"],[role="option"],[role="switch"],[role="checkbox"],'
        + 'dialog,[role="dialog"],[data-website-overlay],canvas,iframe,video,audio,img,svg,[data-native-gestures],'
        + '.leaflet-container,.maplibregl-map,.gm-style')
      || document.documentElement.hasAttribute('data-phone-editing')
      || (window.visualViewport?.scale ?? 1) > 1.01
      || (document.fullscreenElement && document.fullscreenElement !== document.documentElement)) {
      clear();
      return;
    }
    // React can attach a click handler to a row without an HTML attribute.
    for (let node: Element | null = element; node && node !== canvas; node = node.parentElement) {
      if (node instanceof HTMLElement && node.onclick) {
        clear();
        return;
      }
    }
    const touch = event.touches[0];
    down = { x: touch.clientX, y: touch.clientY, time: event.timeStamp, element };
  }
  function end(event: TouchEvent) {
    const tap = down;
    down = undefined;
    if (!tap || event.touches.length || !event.cancelable || event.defaultPrevented ||
      event.timeStamp - tap.time > 240 || window.getSelection()?.isCollapsed === false) {
      clear();
      return;
    }
    if (!first || first.element !== tap.element || tap.time - first.time > 340 ||
        Math.hypot(tap.x - first.x, tap.y - first.y) > 24) {
      first = tap;
      return;
    }
    clear();
    event.preventDefault();
    const point = { x: tap.x, y: tap.y, distance: 1 };
    const anchor = anchorAt(point, canvas);
    const fit = calculateWebsiteScale(document.documentElement.clientWidth);
    const auto = currentWebsiteScale() > fit * 1.05;
    const next = auto ? fit : clampManualWebsiteScale(fit * 2);
    commit(auto ? { mode: 'auto' } : { mode: 'manual', scale: next });
    anchor(point, next);
  }
  document.addEventListener('touchstart', start, { passive: true, capture: true });
  document.addEventListener('touchmove', clear, { passive: true, capture: true });
  document.addEventListener('touchcancel', clear, true);
  document.addEventListener('touchend', end, { passive: false, capture: true });
  window.addEventListener('resize', clear);
  return () => {
    document.removeEventListener('touchstart', start, true);
    document.removeEventListener('touchmove', clear, true);
    document.removeEventListener('touchcancel', clear, true);
    document.removeEventListener('touchend', end, true);
    window.removeEventListener('resize', clear);
  };
}

/** Use the same recoverable page scale for phone pinches with and without fullscreen. */
export function installPhonePinch(canvas: HTMLElement, commit: (value: WebsitePreference) => void) {
  const stopTaps = installReadingTaps(canvas, commit);
  let frame = 0;
  let pan: { dialog: HTMLDialogElement; touch: Touch } | undefined;
  function drag(event: TouchEvent) {
    if (!pan || event.touches.length !== 1 || !event.cancelable) return;
    const touch = event.touches[0];
    const dx = touch.clientX - pan.touch.clientX;
    const dy = touch.clientY - pan.touch.clientY;
    pan.touch = touch;
    const rect = pan.dialog.getBoundingClientRect();
    const horizontal = Math.abs(dx) > Math.abs(dy);
    if (horizontal ? rect.width <= document.documentElement.clientWidth : rect.height <= document.documentElement.clientHeight) return;
    // Let a list or text field consume its own scroll before panning the frame.
    for (let el = event.target as HTMLElement | null; el; el = el.parentElement) {
      const axis = horizontal ? 'overflowX' : 'overflowY';
      if (/auto|scroll/.test(getComputedStyle(el)[axis])) {
        const position = horizontal ? el.scrollLeft : el.scrollTop;
        const end = horizontal ? el.scrollWidth - el.clientWidth : el.scrollHeight - el.clientHeight;
        if ((horizontal ? dx : dy) > 0 ? position > 0 : position < end - 1) return;
      }
      if (el === pan.dialog) break;
    }
    event.preventDefault();
    panDialog(pan.dialog, dx, dy, currentWebsiteScale());
  }
  function resetDialog(event: Event) {
    const dialog = event.target;
    if (dialog instanceof HTMLDialogElement && dialogOffsets.delete(dialog)) dialog.style.removeProperty('translate');
  }
  function realign() {
    for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) {
      if (dialogOffsets.has(dialog)) panDialog(dialog, 0, 0, currentWebsiteScale());
    }
  }
  let gesture: ReturnType<typeof begin> | undefined;
  function begin(point: ReturnType<typeof fingers>) {
    return { point, latest: point, scale: currentWebsiteScale(), anchor: anchorAt(point, canvas) };
  }
  function paint() {
    frame = 0;
    if (!gesture) return;
    const { latest, point, scale, anchor } = gesture;
    const fit = calculateWebsiteScale(document.documentElement.clientWidth);
    const value = clampManualWebsiteScale(scale * latest.distance / point.distance);
    // Returning past the fitted width should snap to Auto, even on a quick pinch.
    const auto = Math.abs(value - fit) < .008 || (scale >= fit && value < fit);
    const next = auto ? fit : value;
    if (Math.abs(currentWebsiteScale() - next) > .0001) {
      commit(auto ? { mode: 'auto' } : { mode: 'manual', scale: next });
    }
    anchor(latest, next);
  }
  function cancel() {
    if (pan) document.removeEventListener('touchmove', drag, true);
    pan = undefined;
    if (gesture) document.removeEventListener('touchmove', move, true);
    cancelAnimationFrame(frame);
    frame = 0;
    gesture = undefined;
  }
  function start(event: TouchEvent) {
    cancel();
    if (!event.cancelable || event.defaultPrevented) return;
    // Leave browser magnification and independently fullscreen media alone.
    if ((window.visualViewport?.scale ?? 1) > 1.01 ||
      (document.fullscreenElement && document.fullscreenElement !== document.documentElement)) return;
    if (event.touches.length === 1 && event.target instanceof Element) {
      const dialog = event.target.closest<HTMLDialogElement>('dialog[open]:not([data-phone-zoom],[data-website-overlay])');
      if (dialog && !event.target.closest('input, textarea, [data-native-gestures]')) {
        const rect = dialog.getBoundingClientRect();
        if (rect.width > document.documentElement.clientWidth || rect.height > document.documentElement.clientHeight) {
          pan = { dialog, touch: event.touches[0] };
          document.addEventListener('touchmove', drag, { passive: false, capture: true });
        }
      }
      return;
    }
    if (event.touches.length !== 2) return;
    for (const touch of Array.from(event.touches)) {
      const target = touch.target;
      if (!(target instanceof Element) ||
        (!canvas.contains(target) && !target.contains(canvas) && !target.closest('[data-website-backdrop], body > dialog[open]:not([data-phone-zoom])')) ||
        target.closest('canvas, video, iframe, .leaflet-container, .maplibregl-map, .gm-style, [data-native-gestures], [aria-labelledby="website-zoom-title"]')) return;
    }
    const point = fingers(event.touches);
    if (point.distance < 8) return;
    event.preventDefault();
    gesture = begin(point);
    document.addEventListener('touchmove', move, { passive: false, capture: true });
  }
  function move(event: TouchEvent) {
    if (!gesture || event.touches.length !== 2) return;
    if (event.cancelable) event.preventDefault();
    gesture.latest = fingers(event.touches);
    if (!frame) frame = requestAnimationFrame(paint);
  }
  function finish() {
    if (frame) {
      cancelAnimationFrame(frame);
      paint();
    }
    cancel();
  }
  document.addEventListener('close', resetDialog, true);
  window.addEventListener('resize', realign);
  window.addEventListener('aim4price:canvas-geometry', realign);
  document.addEventListener('touchstart', start, { passive: false, capture: true });
  document.addEventListener('touchend', finish, true);
  document.addEventListener('touchcancel', cancel, true);
  window.addEventListener('orientationchange', cancel);
  document.addEventListener('fullscreenchange', cancel);
  return () => {
    stopTaps();
    cancel();
    document.removeEventListener('close', resetDialog, true);
    window.removeEventListener('resize', realign);
    window.removeEventListener('aim4price:canvas-geometry', realign);
    document.removeEventListener('touchstart', start, true);
    document.removeEventListener('touchend', finish, true);
    document.removeEventListener('touchcancel', cancel, true);
    window.removeEventListener('orientationchange', cancel);
    document.removeEventListener('fullscreenchange', cancel);
  };
}
