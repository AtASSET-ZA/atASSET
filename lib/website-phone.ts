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
  'annual-review', 'budgets', 'valuations', 'disposed-assets', 'parts',
]);

export function phoneWorkspace(path: string) {
  const section = path.split('/')[1];
  return wideSections.has(section) ? section : null;
}

const quietRoutes = new Set([
  'auth', 'reset-password', 'contact-us', 'drop-invoice', 'maintenance-email-preferences',
  'messages', 'chat', 'upload', 'photos',
]);

export function isQuietPhoneRoute(path: string) {
  return path.split('/').some(part => quietRoutes.has(part));
}

export const ROTATION_COOLDOWN_MS = 10 * 60 * 1000;

/** Only consider reminders on arrival or when entering a different workspace. */
export function shouldRemindRotation(path: string, previous: string | null, lastChoice: number, now: number) {
  const section = phoneWorkspace(path);
  if (isQuietPhoneRoute(path)) return false;
  const elapsed = now - lastChoice;
  if (lastChoice > 0 && elapsed >= 0 && elapsed < ROTATION_COOLDOWN_MS) return false;
  return previous === null || (section !== null && section !== phoneWorkspace(previous));
}

type Direction = 'portrait' | 'landscape';
export type RotationState = 'idle' | 'turning' | 'manual' | Direction;

/**
 * A fulfilled lock is only an acknowledgement. Some phones resize first,
 * others resolve first, and an interrupted request may never settle at all.
 * Own one request at a time and finish it from observed phone geometry.
 */
export function createPhoneRotation(report: (state: RotationState) => void) {
  const root = document.documentElement;
  const pointer = window.matchMedia('(any-pointer: coarse)');
  let ownsFullscreen = false;
  let locked: ScreenOrientation | undefined;
  let pending: { target: Direction; timer: number; requestedFullscreen: boolean } | undefined;

  function release() {
    try { locked?.unlock?.(); } catch { /* Already released by the browser. */ }
    locked = undefined;
  }

  function exit() {
    if (ownsFullscreen && document.fullscreenElement === root) {
      void document.exitFullscreen().catch(() => {});
    }
    ownsFullscreen = false;
  }

  function finish(state: RotationState) {
    if (!pending) return;
    window.clearTimeout(pending.timer);
    pending = undefined;
    if (state === 'manual' || state === 'idle') {
      release();
      exit();
    }
    report(state);
  }

  function observe(direction: Direction | null) {
    if (pending && pending.target === direction) finish(direction);
  }

  function fullscreenChanged() {
    if (!document.fullscreenElement) {
      ownsFullscreen = false;
      if (pending?.requestedFullscreen) finish('manual');
      else if (locked) {
        release();
        report('idle');
      }
    }
  }
  document.addEventListener('fullscreenchange', fullscreenChanged);

  async function request(target: Direction) {
    if (pending) return;
    const orientation = screen.orientation as (ScreenOrientation & {
      lock?: (mode: Direction) => Promise<void>;
    }) | undefined;
    if (!orientation?.lock || (document.fullscreenElement && document.fullscreenElement !== root)) {
      report('manual');
      return;
    }

    const attempt = {
      target, requestedFullscreen: false,
      timer: window.setTimeout(() => {
        if (pending !== attempt) return;
        observe(currentPhoneOrientation(pointer));
        if (pending === attempt) finish('manual');
      }, 3000),
    };
    pending = attempt;
    report('turning');
    // Fullscreen must start during the tap. Installed apps can sometimes
    // lock directly, even if the fullscreen request is unavailable or denied.
    if (!document.fullscreenElement && root.requestFullscreen && document.fullscreenEnabled !== false) {
      attempt.requestedFullscreen = true;
      try {
        await root.requestFullscreen();
        if (pending !== attempt) {
          if (!pending && !locked && document.fullscreenElement === root) void document.exitFullscreen().catch(() => {});
          return;
        }
        ownsFullscreen = document.fullscreenElement === root;
      } catch {
        if (pending !== attempt) return;
        attempt.requestedFullscreen = false;
      }
    }
    if (pending !== attempt) return;
    locked = orientation;
    try {
      await orientation.lock(target);
      if (pending === attempt) observe(currentPhoneOrientation(pointer));
    } catch {
      if (pending !== attempt) return;
      // A rejected reversal must not keep the previous direction pinned.
      release();
      observe(currentPhoneOrientation(pointer));
      if (pending === attempt) finish('manual');
    }
  }

  return {
    request, observe,
    get locked() { return !!locked; },
    followPhone() {
      if (pending) finish('idle');
      else {
        release();
        exit();
        report('idle');
      }
    },
    cancel() { finish('idle'); },
    dispose() {
      document.removeEventListener('fullscreenchange', fullscreenChanged);
      if (pending) window.clearTimeout(pending.timer);
      pending = undefined;
      release();
      exit();
    },
  };
}

const modalSelector = 'dialog[open]:not([data-phone-zoom]), [aria-modal="true"]:not(dialog,[data-mobile-landscape-entry]), [data-page-scroll-lock]';

export function phoneDialogOpen() {
  return Array.from(document.querySelectorAll(modalSelector)).some(el => el.getClientRects().length > 0);
}

// Keep one checkpoint for a stack of related editors. A nested calendar
// or a change of wizard step is not a return to the underlying register.
export function watchPhoneDialogs(
  setHost: (host: HTMLDialogElement | null) => void,
  capture: () => () => void,
) {
  let restore: (() => void) | undefined;
  let frame = 0;
  const sync = () => {
    const dialogs = document.querySelectorAll<HTMLDialogElement>('dialog[open]:not([data-phone-zoom])');
    const focused = document.activeElement?.closest<HTMLDialogElement>('dialog[open]:not([data-phone-zoom])');
    setHost(focused ?? dialogs[dialogs.length - 1] ?? null);
    cancelAnimationFrame(frame);
    if (phoneDialogOpen()) {
      restore ??= capture();
    } else if (restore) {
      frame = requestAnimationFrame(() => {
        if (phoneDialogOpen()) return;
        restore?.();
        restore = undefined;
      });
    }
  };
  const observer = new MutationObserver(records => {
    if (records.some(record => record.type === 'attributes' ||
      [...record.addedNodes, ...record.removedNodes].some(node => node instanceof Element &&
        (node.matches(modalSelector) || node.querySelector(modalSelector))))) sync();
  });
  sync();
  observer.observe(document.body, {
    childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'aria-modal', 'data-page-scroll-lock'],
  });
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
  };
}
