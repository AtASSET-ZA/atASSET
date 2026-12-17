import { WEBSITE_PHONE_SHORT_SIDE_MAX } from './website-canvas';

/** Avoid user-agent sniffing: desktop mode and embedded browsers can disguise it. */
type PhoneGeometry = {
  width: number; height: number; screenWidth: number; screenHeight: number;
  touch: boolean; orientation?: string; legacyAngle?: number;
};

export function phoneOrientation(input: PhoneGeometry): 'portrait' | 'landscape' | null {
  const { width, height, screenWidth, screenHeight, touch, orientation, legacyAngle } = input;
  if (!touch) return null;
  const valid = (value: number) => Number.isFinite(value) && value > 0;
  const hasScreen = valid(screenWidth) && valid(screenHeight);
  // Physical CSS screen size survives desktop mode, keyboards and pinch zoom.
  const shortSide = hasScreen ? Math.min(screenWidth, screenHeight) : Math.min(width, height);
  if (!valid(shortSide) || shortSide > WEBSITE_PHONE_SHORT_SIDE_MAX) return null;
  if (orientation?.startsWith('portrait')) return 'portrait';
  if (orientation?.startsWith('landscape')) return 'landscape';
  // Older iPhone/WebView implementations expose an angle instead of a type.
  if (typeof legacyAngle === 'number' && Number.isFinite(legacyAngle)) {
    return legacyAngle % 180 === 0 ? 'portrait' : 'landscape';
  }
  if (!valid(width) || !valid(height) || width === height) return null;
  return height > width ? 'portrait' : 'landscape';
}

export function shouldShowPhoneLandscapeEntry(input: PhoneGeometry): boolean {
  return phoneOrientation(input) === 'portrait';
}

export function listenToMediaQuery(query: MediaQueryList, listener: () => void): () => void {
  if (typeof query.addEventListener === 'function') {
    query.addEventListener('change', listener);
    return () => query.removeEventListener('change', listener);
  }
  if (typeof query.addListener === 'function') {
    query.addListener(listener);
    return () => query.removeListener(listener);
  }
  return () => {};
}

export function hasTouchInput(query: MediaQueryList): boolean {
  return query.matches || navigator.maxTouchPoints > 0 || 'ontouchstart' in window;
}

export function currentPhoneOrientation(query: MediaQueryList) {
  return phoneOrientation({
    width: document.documentElement.clientWidth || window.innerWidth,
    height: document.documentElement.clientHeight || window.innerHeight,
    screenWidth: window.screen.width,
    screenHeight: window.screen.height,
    touch: hasTouchInput(query),
    orientation: window.screen.orientation?.type,
    legacyAngle: (window as Window & { orientation?: number }).orientation,
  });
}

/** Some browsers emit rotation before their viewport geometry has settled. */
export function observePhoneGeometry(query: MediaQueryList, sync: () => void): () => void {
  let frame = 0;
  let timer: ReturnType<typeof setTimeout>;
  const update = () => {
    sync();
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    frame = requestAnimationFrame(sync);
    timer = setTimeout(sync, 250);
  };
  const orientation = window.screen.orientation;
  const viewport = window.visualViewport;
  window.addEventListener('resize', update);
  window.addEventListener('orientationchange', update);
  window.addEventListener('aim4price:keyboard-settled', update);
  window.addEventListener('pageshow', update);
  document.addEventListener('visibilitychange', update);
  orientation?.addEventListener?.('change', update);
  viewport?.addEventListener('resize', update);
  const stopMedia = listenToMediaQuery(query, update);
  update();
  return () => {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    window.removeEventListener('resize', update);
    window.removeEventListener('orientationchange', update);
    window.removeEventListener('aim4price:keyboard-settled', update);
    window.removeEventListener('pageshow', update);
    document.removeEventListener('visibilitychange', update);
    orientation?.removeEventListener?.('change', update);
    viewport?.removeEventListener('resize', update);
    stopMedia();
  };
}

const wideSections = new Set([
  'asset-register', 'asset-registers', 'my-invoices', 'dealer-costs', 'fuel',
  'maintenance', 'tracking', 'leads', 'shared-enquiries', 'asset-share',
]);

export const ROTATION_COOLDOWN_MS = 10 * 60 * 1000;

/** Only consider reminders on arrival or when entering a different workspace. */
export function shouldRemindRotation(path: string, previous: string | null, lastChoice: number, now: number) {
  const section = path.split('/')[1];
  const elapsed = now - lastChoice;
  if (lastChoice > 0 && elapsed >= 0 && elapsed < ROTATION_COOLDOWN_MS) return false;
  return previous === null || (section !== previous.split('/')[1] && wideSections.has(section));
}
