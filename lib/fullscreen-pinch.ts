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
    if (overlay) {
      overlay.scrollBy({ left: dx / next, top: dy / next, behavior: 'instant' });
    } else if (!document.fullscreenElement && canvas.parentElement?.hasAttribute('data-phone-pan')) {
      canvas.parentElement.scrollBy({ left: dx, behavior: 'instant' });
      window.scrollBy({ top: dy, behavior: 'instant' });
    } else {
      window.scrollBy({ left: dx, top: dy, behavior: 'instant' });
    }
  };
}

/** Use the same recoverable page scale for phone pinches with and without fullscreen. */
export function installPhonePinch(canvas: HTMLElement, commit: (value: WebsitePreference) => void) {
  let frame = 0;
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
    if (gesture) document.removeEventListener('touchmove', move, true);
    cancelAnimationFrame(frame);
    frame = 0;
    gesture = undefined;
  }
  function start(event: TouchEvent) {
    cancel();
    if (event.touches.length !== 2 || !event.cancelable || event.defaultPrevented) return;
    // Leave browser magnification and independently fullscreen media alone.
    if ((window.visualViewport?.scale ?? 1) > 1.01 ||
      (document.fullscreenElement && document.fullscreenElement !== document.documentElement)) return;
    for (const touch of Array.from(event.touches)) {
      const target = touch.target;
      if (!(target instanceof Element) ||
        (!canvas.contains(target) && !target.contains(canvas) && !target.closest('[data-website-backdrop]')) ||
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
  document.addEventListener('touchstart', start, { passive: false, capture: true });
  document.addEventListener('touchend', finish, true);
  document.addEventListener('touchcancel', cancel, true);
  window.addEventListener('orientationchange', cancel);
  document.addEventListener('fullscreenchange', cancel);
  return () => {
    cancel();
    document.removeEventListener('touchstart', start, true);
    document.removeEventListener('touchend', finish, true);
    document.removeEventListener('touchcancel', cancel, true);
    window.removeEventListener('orientationchange', cancel);
    document.removeEventListener('fullscreenchange', cancel);
  };
}
