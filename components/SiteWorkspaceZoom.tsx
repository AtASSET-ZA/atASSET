'use client';

import Image from 'next/image';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { usePathname } from 'next/navigation';
import {
  WEBSITE_DESIGN_WIDTH, WEBSITE_DESIGN_HEIGHT, WEBSITE_MIN_MANUAL_SCALE,
  WEBSITE_MAX_MANUAL_SCALE, WEBSITE_SCALE_STEP, WEBSITE_PREFERENCE_KEY,
  WEBSITE_OVERLAY_ROOT_ID, calculateWebsiteScale,
  stepWebsiteScale, isNativeWorkspace, websiteLayoutHeight, clampManualWebsiteScale,
  type WebsitePreference,
} from '../lib/website-canvas';
import {
  listenToMediaQuery, observePhoneGeometry, currentPhoneOrientation,
  createPhoneRotation, type RotationState, watchPhoneDialogs, phoneDialogOpen, phoneWorkspace, isQuietPhoneRoute,
} from '../lib/website-phone';
import { installPhonePinch } from '../lib/fullscreen-pinch';
import styles from './SiteWorkspaceZoom.module.css';
import { WebsiteCanvasContext } from './WebsitePortal';
import { AppViewportBackground } from './AppPatternBackground';
import PhoneInstallInvite from './PhoneInstallInvite';
import { hasShown, isInstallPage, markShown, noteGuideEnded } from '../lib/phone-prompts';

const FIT_BUTTON_RATIO = 1.25;

function quietPhoneTask(pathname: string) {
  // An inactive session can render Switch account at the same URL as a new signup.
  if (pathname === '/auth' && document.getElementById('switch-account-heading')) return true;
  return isQuietPhoneRoute(pathname, window.location.hash, window.location.search);
}

function relativeSize(ratio: number, fit: number): WebsitePreference {
  return Math.abs(ratio - 1) < .001 ? { mode: 'auto' } :
    { mode: 'manual', scale: clampManualWebsiteScale(ratio * fit) };
}

function availableUnzoomedWidth(coarsePointer: boolean): number {
  // Touch browsers and device emulation must fit the layout viewport. The outer
  // window can still be desktop-sized; clientWidth is stable during pinch zoom.
  if (coarsePointer) return Math.max(1, document.documentElement.clientWidth);
  // Browser zoom changes innerWidth, but must not cause Aim4price to cancel
  // the user's magnification. outerWidth remains stable across browser zoom.
  // The scrollbar belongs to viewport mechanics, not the desktop composition.
  const width = window.outerWidth > 0 ? window.outerWidth : window.innerWidth;
  return Math.max(1, width - Math.max(0, window.innerWidth - document.documentElement.getBoundingClientRect().width));
}

function syncOverlayWidth(overlay: HTMLElement) {
  const style = getComputedStyle(overlay);
  const padding = (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0);
  const width = `${WEBSITE_DESIGN_WIDTH - padding}px`;
  if (overlay.style.getPropertyValue('--website-dialog-reference-width') !== width) {
    overlay.style.setProperty('--website-dialog-reference-width', width);
  }
}

export default function SiteWorkspaceZoom({ children, footer }: {
  children: ReactNode;
  footer: ReactNode;
}) {
  const pathname = usePathname() || '/';
  const native = isNativeWorkspace(pathname);
  const qrScan = pathname.startsWith('/fuel-scan/') || pathname.startsWith('/scan/');
  // Mount the GPS gate only after the phone prompts have finished.
  const [readyScan, setReadyScan] = useState<string | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [showPinchGuide, setShowPinchGuide] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const rotation = useRef<ReturnType<typeof createPhoneRotation> | null>(null);
  const [rotationState, setRotationState] = useState<RotationState>('idle');
  const landscapeDialogRef = useRef<HTMLElement>(null);
  const zoomDialogRef = useRef<HTMLDialogElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const [actionHost, setActionHost] = useState<HTMLDialogElement | null>(null);
  const pinchStageRef = useRef<HTMLDivElement>(null);
  const [showZoom, setShowZoom] = useState(false);
  const [phoneOrientation, setPhoneOrientation] = useState<'portrait' | 'landscape' | null>(null);
  const isPhone = !!phoneOrientation;
  const target = phoneOrientation === 'portrait' ? 'landscape' : 'portrait';
  const previousPath = useRef<string | null>(null);
  const syncOverlayWidths = useCallback(() => {
    canvasRef.current?.querySelectorAll<HTMLElement>('[data-website-overlay]').forEach(syncOverlayWidth);
  }, []);
  const [preference, setPreference] = useState<WebsitePreference>({ mode: 'auto' });
  const [automaticScale, setAutomaticScale] = useState(1);
  const [loaded, setLoaded] = useState(false);
  const [controlHost, setControlHost] = useState<HTMLElement | null>(null);
  const [showIntro, setShowIntro] = useState(false);
  const [showLandscapeEntry, setShowLandscapeEntry] = useState(false);
  const scale = preference.mode === 'manual' ? preference.scale : automaticScale;
  const showActions = isPhone && !native && !showLandscapeEntry && !showZoom && !showPinchGuide;
  const showFit = showActions && scale >= automaticScale * FIT_BUTTON_RATIO;

  const [compact, setCompact] = useState(false);
  const [zoomHint, setZoomHint] = useState('');
  const zoomMemory = useRef(new Map<string, number>());
  const workspace = useRef<string | null>(null);
  const reading = useRef({ ratio: 1, fit: 1 });
  const editorRatio = useRef<number | null>(null);

  // Remember magnification relative to fitted width, only during this visit.
  // An editor's temporary zoom must never become the workspace preference.
  useLayoutEffect(() => {
    const next = isPhone && !native ? phoneWorkspace(pathname) : null;
    if (workspace.current !== next) {
      if (workspace.current) zoomMemory.current.set(workspace.current, editorRatio.current ?? reading.current.ratio);
      workspace.current = next;
      if (isPhone && !native) setPreference(relativeSize(zoomMemory.current.get(next ?? '') ?? 1, automaticScale));
    }
    reading.current = { ratio: scale / automaticScale, fit: automaticScale };
  }, [isPhone, native, pathname, scale, automaticScale]);

  useLayoutEffect(() => {
    const viewport = canvasRef.current?.parentElement;
    editorRatio.current = null;
    setEditorOpen(false);
    if (!isPhone || native || !viewport) return;
    // A showModal() dialog makes controls outside it inert. Keep the controls
    // inside the active dialog, above its scrolling and clipping regions.
    return watchPhoneDialogs(setActionHost, () => {
      const { ratio, fit } = reading.current;
      editorRatio.current = ratio;
      setEditorOpen(true);
      const url = location.href;
      const x = window.scrollX + viewport.scrollLeft;
      const y = window.scrollY;
      return () => {
        editorRatio.current = null;
        setEditorOpen(false);
        if (url !== location.href || !viewport.isConnected) return;
        const currentFit = reading.current.fit;
        const previousSize = relativeSize(ratio, currentFit);
        const restoredScale = previousSize.mode === 'auto' ? currentFit : previousSize.scale;
        const factor = restoredScale / (fit * ratio);
        if (Math.abs(reading.current.ratio - ratio) > .001) flushSync(() => setPreference(previousSize));
        const panInViewport = !document.fullscreenElement && viewport.hasAttribute('data-phone-pan');
        viewport.scrollLeft = panInViewport ? x * factor : 0;
        window.scrollTo({ left: panInViewport ? 0 : x * factor, top: y * factor, behavior: 'instant' });
      };
    });
  }, [isPhone, native, pathname]);

  useEffect(() => {
    setCompact(false);
    if (!showActions || rotationState !== 'idle') return;
    const timer = window.setTimeout(() => setCompact(true), 4500);
    return () => window.clearTimeout(timer);
  }, [showActions, rotationState, phoneOrientation, pathname]);

  useEffect(() => {
    if (!zoomHint) return;
    const timer = window.setTimeout(() => setZoomHint(''), 1300);
    return () => window.clearTimeout(timer);
  }, [zoomHint]);

  useLayoutEffect(() => {
    const actions = actionsRef.current;
    if (!showActions || !actions || !actionHost || !actions.showPopover) return;
    actions.setAttribute('popover', 'manual');
    if (actions.isConnected) actions.showPopover();
  }, [actionHost, showActions]);

  useLayoutEffect(() => {
    if (!isPhone || native) return;
    const control = actionsRef.current ?? zoomDialogRef.current ?? pinchStageRef.current;
    if (!control) return;
    // A mobile browser can enlarge its fixed positioning area to the width
    // of the zoomed page. Keep controls inside the part actually on screen.
    const viewport = window.visualViewport;
    const place = () => {
      const root = document.documentElement;
      control.style.setProperty('--phone-width', `${viewport?.width ?? root.clientWidth}px`);
      control.style.setProperty('--phone-height', `${viewport?.height ?? root.clientHeight}px`);
      control.style.setProperty('--phone-left', `${viewport?.offsetLeft ?? 0}px`);
      control.style.setProperty('--phone-top', `${viewport?.offsetTop ?? 0}px`);
    };
    place();
    viewport?.addEventListener('scroll', place);
    viewport?.addEventListener('resize', place);
    window.addEventListener('resize', place);
    return () => {
      viewport?.removeEventListener('scroll', place);
      viewport?.removeEventListener('resize', place);
      window.removeEventListener('resize', place);
    };
  }, [isPhone, native, showActions, actionHost, showZoom, showPinchGuide]);

  useLayoutEffect(() => {
    if (native) return;
    const controller = createPhoneRotation(setRotationState);
    rotation.current = controller;
    setRotationState('idle');
    return () => {
      rotation.current = null;
      controller.dispose();
    };
  }, [native]);

  useLayoutEffect(() => {
    if (native) return;
    if (!isPhone || !canvasRef.current) return;
    return installPhonePinch(canvasRef.current, next => {
      // Commit once per animation frame before measuring the new focal point.
      flushSync(() => setPreference(next));
      if (next.mode === 'auto') setZoomHint('Fitted to screen');
      else if (next.scale === WEBSITE_MAX_MANUAL_SCALE) setZoomHint('Maximum zoom');
      else if (next.scale === WEBSITE_MIN_MANUAL_SCALE) setZoomHint('Minimum zoom');
      else setZoomHint('');
    });
  }, [native, isPhone]);

  useLayoutEffect(() => {
    if (native) return;
    // Manual adjustments last only for this visit; never restore a stale device size.
    setPreference({ mode: 'auto' });
    try { localStorage.removeItem(WEBSITE_PREFERENCE_KEY); } catch { /* Storage is optional. */ }
    const coarsePointer = window.matchMedia('(hover: none) and (pointer: coarse)');
    const anyPointer = window.matchMedia('(any-pointer: coarse)');
    let lastWidth = 0;
    const syncAutomaticScale = () => {
      const phone = currentPhoneOrientation(anyPointer);
      const width = availableUnzoomedWidth(coarsePointer.matches || !!phone);
      if (width <= 1 || width === lastWidth) return;
      const fit = calculateWebsiteScale(width);
      if (phone && lastWidth) {
        const previousFit = calculateWebsiteScale(lastWidth);
        setPreference(current => current.mode === 'auto' ? current : relativeSize(current.scale / previousFit, fit));
      }
      lastWidth = width;
      setAutomaticScale(fit);
    };
    const resetForVisit = () => {
      zoomMemory.current.clear();
      setPreference({ mode: 'auto' });
      setShowZoom(false);
      syncAutomaticScale();
    };
    window.addEventListener('pageshow', resetForVisit);
    syncAutomaticScale();
    setLoaded(true);
    window.addEventListener('resize', syncAutomaticScale);
    window.addEventListener('orientationchange', syncAutomaticScale);
    const stopMedia = listenToMediaQuery(coarsePointer, syncAutomaticScale);
    return () => {
      window.removeEventListener('pageshow', resetForVisit);
      window.removeEventListener('resize', syncAutomaticScale);
      window.removeEventListener('orientationchange', syncAutomaticScale);
      stopMedia();
    };
  }, [native]);

  // A few native <dialog> portals must remain direct body children. Give
  // those siblings the canvas scale once, leaving the phone controls alone.
  useLayoutEffect(() => {
    if (!isPhone || native) return;
    const body = document.body;
    body.dataset.websitePhone = '';
    body.style.setProperty('--website-phone-width', `${WEBSITE_DESIGN_WIDTH}px`);
    body.style.setProperty('--website-phone-height', `${WEBSITE_DESIGN_HEIGHT}px`);
    return () => {
      delete body.dataset.websitePhone;
      body.style.removeProperty('--website-phone-scale');
      body.style.removeProperty('--website-phone-width');
      body.style.removeProperty('--website-phone-height');
    };
  }, [isPhone, native]);

  useLayoutEffect(() => {
    if (isPhone && !native) document.body.style.setProperty('--website-phone-scale', String(scale));
  }, [isPhone, native, scale]);

  const playPinchGuide = useCallback((replay = false) => {
    if (!replay && (quietPhoneTask(pathname) || hasShown('guide') || document.hidden ||
      document.documentElement.hasAttribute('data-phone-editing') || phoneDialogOpen())) return;
    markShown('guide');
    setShowIntro(false);
    setShowZoom(false);
    setShowPinchGuide(true);
  }, [pathname]);

  const finishEntry = useCallback((choice: 'landscape' | 'portrait' | 'dismissed') => {
    if (choice !== 'landscape') {
      rotation.current?.cancel();
      setRotationState('idle');
    }
    setShowLandscapeEntry(false);
    markShown('rotation');
    playPinchGuide(qrScan);
  }, [playPinchGuide, qrScan]);

  useLayoutEffect(() => {
    if (!qrScan) setReadyScan(null);
    if (native) {
      previousPath.current = null;
      setPhoneOrientation(null);
      setShowLandscapeEntry(false);
      setShowPinchGuide(false);
      return;
    }
    const coarsePointer = window.matchMedia('(any-pointer: coarse)');
    const syncLandscapeEntry = () => {
      const entry = pathname === '/auth' ? pathname + window.location.hash : pathname;
      if (document.documentElement.hasAttribute('data-phone-editing')) {
        if (!qrScan && pathname !== '/auth') previousPath.current = entry;
        return;
      }
      const orientation = currentPhoneOrientation(coarsePointer);
      rotation.current?.observe(orientation);
      setPhoneOrientation(orientation);
      if (!orientation) {
        if (qrScan) setReadyScan(pathname);
        previousPath.current = null;
        setShowLandscapeEntry(false);
        return;
      }
      if (document.hidden) return;
      if (orientation === 'landscape' && landscapeDialogRef.current) {
        finishEntry('landscape');
        previousPath.current = entry;
        return;
      }
      if (previousPath.current === entry) return;
      previousPath.current = entry;
      if (qrScan && new URLSearchParams(window.location.search).get('resume') === '1') {
        try {
          const code = pathname.split('/')[2].toUpperCase();
          if (sessionStorage.getItem((pathname.startsWith('/scan/') ? 'asset-login:' : 'tank-login:') + code)) {
            setReadyScan(pathname);
            return;
          }
        } catch { /* Without a login handoff, run the normal scan introduction. */ }
      }
      if (!qrScan && (quietPhoneTask(pathname) || phoneDialogOpen())) {
        if (pathname === '/auth') setShowPinchGuide(false);
        setShowLandscapeEntry(false);
        return;
      }
      if (orientation === 'portrait' && (qrScan || !hasShown('rotation'))) {
        setShowLandscapeEntry(true);
        return;
      }
      // Arriving in landscape already satisfies the rotation request.
      markShown('rotation');
      setShowLandscapeEntry(false);
      playPinchGuide(qrScan);
    };
    const stop = observePhoneGeometry(coarsePointer, syncLandscapeEntry);
    if (pathname !== '/auth') return stop;
    // Switching between Login and Sign up changes only the hash, not usePathname().
    window.addEventListener('hashchange', syncLandscapeEntry);
    return () => {
      window.removeEventListener('hashchange', syncLandscapeEntry);
      stop();
    };
  }, [native, pathname, finishEntry, playPinchGuide, qrScan]);

  useEffect(() => {
    if (rotationState === 'idle' || rotationState === 'turning') return;
    // A browser can update screen.orientation without sending a resize event.
    if (rotationState === 'landscape' || rotationState === 'portrait') {
      setPhoneOrientation(rotationState);
      if (rotationState === 'landscape' && landscapeDialogRef.current) finishEntry('landscape');
    }
    const timer = window.setTimeout(() => setRotationState('idle'), rotationState === 'manual' ? 3200 : 1400);
    return () => window.clearTimeout(timer);
  }, [rotationState, finishEntry]);

  useEffect(() => {
    if (!showPinchGuide) return;
    const hide = () => {
      noteGuideEnded();
      if (qrScan) setReadyScan(pathname);
      setShowPinchGuide(false);
    };
    if (editorOpen) {
      hide();
      return;
    }
    const timer = window.setTimeout(hide, 4800);
    window.addEventListener('pointerdown', hide, true);
    window.addEventListener('touchstart', hide, { capture: true, passive: true });
    window.addEventListener('keydown', hide, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', hide, true);
      window.removeEventListener('touchstart', hide, true);
      window.removeEventListener('keydown', hide, true);
    };
  }, [showPinchGuide, editorOpen, pathname, qrScan]);

  // Restore interaction in the same commit that removes the rotation prompt.
  // A passive cleanup can leave a visible canvas inert for an extra frame.
  useLayoutEffect(() => {
    if (!showLandscapeEntry || native) return;
    const html = document.documentElement;
    const body = document.body;
    const previousHtmlOverflow = html.style.overflow;
    const previousBodyOverflow = body.style.overflow;
    const canvas = canvasRef.current;

    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    canvas?.setAttribute('inert', '');
    landscapeDialogRef.current?.focus({ preventScroll: true });

    return () => {
      html.style.overflow = previousHtmlOverflow;
      body.style.overflow = previousBodyOverflow;
      canvas?.removeAttribute('inert');
    };
  }, [native, showLandscapeEntry]);

  useEffect(() => {
    if (!showZoom || native) return;
    const previousFocus = document.activeElement;
    zoomDialogRef.current?.showModal();
    return () => {
      if (previousFocus instanceof HTMLElement) queueMicrotask(() => previousFocus.focus({ preventScroll: true }));
    };
  }, [showZoom, native, isPhone]);

  useLayoutEffect(() => {
    if (native) return;
    const viewportElement = canvasRef.current?.parentElement;
    const syncCanvasOrigin = () => {
      const canvas = canvasRef.current;
      if (canvas) canvas.style.setProperty('--website-canvas-left', `${canvas.getBoundingClientRect().left / scale}px`);
    };
    let previousHeight = 0, previousWidth = 0;
    const syncViewport = () => {
      const height = Math.round(websiteLayoutHeight());
      const width = document.documentElement.getBoundingClientRect().width;
      if (height < 1 || width < 1 || (previousHeight === height && previousWidth === width)) return;
      previousHeight = height;
      canvasRef.current?.style.setProperty('--website-visible-height', `${height / scale}px`);
      // A zoomed editor should grow with its contents. Pan the enclosing
      // overlay instead of shrinking its body between the title and actions.
      canvasRef.current?.style.setProperty('--website-dialog-rest-height', `${height / Math.min(scale, automaticScale)}px`);
      canvasRef.current?.style.setProperty('--website-visible-width', `${width / scale}px`);
      syncCanvasOrigin();
      // Overlay padding is in logical pixels and only changes with layout width.
      if (previousWidth && previousWidth !== width) syncOverlayWidths();
      previousWidth = width;
      window.dispatchEvent(new Event('aim4price:canvas-geometry'));
    };
    syncViewport();
    window.addEventListener('aim4price:keyboard-settled', syncViewport);
    window.addEventListener('resize', syncViewport);
    window.addEventListener('scroll', syncCanvasOrigin, { passive: true });
    viewportElement?.addEventListener('scroll', syncCanvasOrigin, { passive: true });
    window.visualViewport?.addEventListener('resize', syncViewport);
    return () => {
      window.removeEventListener('aim4price:keyboard-settled', syncViewport);
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('scroll', syncCanvasOrigin);
      viewportElement?.removeEventListener('scroll', syncCanvasOrigin);
      window.visualViewport?.removeEventListener('resize', syncViewport);
    };
  }, [native, scale, automaticScale, syncOverlayWidths]);

  useLayoutEffect(() => {
    setControlHost(null);
    const canvas = canvasRef.current;
    if (native || !canvas) return;
    const bindControls = () => {
      syncOverlayWidths();
      const header = canvas.querySelector('a[aria-label="Go to atASSET home"]')?.closest('header');
      const zoomHost = canvas.querySelector('[data-admin-zoom-host]')
        ?? canvas.querySelector('[data-website-zoom-host="showroom"]')
        ?? header?.querySelector('[data-website-zoom-host]');
      setControlHost(zoomHost instanceof HTMLElement ? zoomHost : null);
    };
    bindControls();
    const portal = document.getElementById(WEBSITE_OVERLAY_ROOT_ID);
    const observer = new MutationObserver(records => {
      // Changes inside a dialog cannot replace the page header. Size only newly mounted overlays.
      if (!portal || records.some(record => !portal.contains(record.target))) {
        bindControls();
        return;
      }
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (!(node instanceof HTMLElement) || !portal.contains(node)) continue;
          if (node.hasAttribute('data-website-overlay')) syncOverlayWidth(node);
          node.querySelectorAll<HTMLElement>('[data-website-overlay]').forEach(syncOverlayWidth);
        }
      }
    });
    // A streamed header may still be hydrating when the canvas mounts.
    // Wait for its host marker before inserting portal children into it.
    observer.observe(canvas, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-website-zoom-host'] });
    return () => observer.disconnect();
  }, [native, pathname, syncOverlayWidths]);

  const changeScale = useCallback((delta: number) => {
    setShowIntro(false);
    setShowZoom(true);
    setPreference((current) => ({
      mode: 'manual',
      scale: stepWebsiteScale(current.mode === 'manual' ? current.scale : automaticScale, delta),
    }));
  }, [automaticScale]);

  function rotateScreen() {
    setZoomHint('');
    if (!landscapeDialogRef.current) markShown('rotation');
    void rotation.current?.request(target);
  }

  function fitToScreen() {
    if (!isPhone) {
      setPreference({ mode: 'auto' });
      return;
    }
    // Keep the same section of a long page in view as the canvas shrinks.
    const viewport = window.visualViewport;
    const middle = (viewport?.height ?? document.documentElement.clientHeight) / 2;
    const top = ((viewport?.pageTop ?? window.scrollY) + middle) * automaticScale / scale - middle;
    flushSync(() => setPreference({ mode: 'auto' }));
    if (!showZoom) setZoomHint('Fitted to screen');
    window.scrollTo({ top: Math.max(0, top), left: 0, behavior: 'instant' });
  }

  useEffect(() => {
    setShowIntro(false);
    if (native || isPhone || pathname !== '/' || !controlHost || !loaded) return;
    const key = `${WEBSITE_PREFERENCE_KEY}.intro`;
    try { if (localStorage.getItem(key) === 'seen') return; } catch { /* Storage is optional. */ }
    let hideTimer: ReturnType<typeof setTimeout>;
    const timer = setTimeout(() => {
      setShowIntro(true);
      try { localStorage.setItem(key, 'seen'); } catch { /* The hint may repeat next visit. */ }
      hideTimer = setTimeout(() => setShowIntro(false), 5200);
    }, 900);
    return () => { clearTimeout(timer); clearTimeout(hideTimer); };
  }, [native, isPhone, pathname, controlHost, loaded]);


  if (native) {
    // Preserve the original root structure and footer/tracker ordering for
    // operational and device-native routes. No website variables reach them.
    return <><div className={styles.root}>{children}</div>{footer}</>;
  }

  const canvasStyle = {
    width: WEBSITE_DESIGN_WIDTH,
    zoom: scale,
    '--website-scale': scale,
    // Fixed touch targets such as Contact and Rotate keep their screen size.
    '--website-control-zoom': 1 / scale,
    '--website-design-width': `${WEBSITE_DESIGN_WIDTH}px`,
    '--website-dialog-reference-width': `${WEBSITE_DESIGN_WIDTH}px`,
    '--website-design-height': `${WEBSITE_DESIGN_HEIGHT}px`,
    '--website-design-vw': `${WEBSITE_DESIGN_WIDTH / 100}px`,
    '--website-design-vh': `${WEBSITE_DESIGN_HEIGHT / 100}px`,
    '--website-visible-height': `${WEBSITE_DESIGN_HEIGHT}px`,
  } as CSSProperties;
  const percentage = Math.round(scale * 100);
  const controls = (
    <div className={`${styles.controls} ${showIntro ? styles.controlsIntro : ''}`} role="toolbar" aria-label="atASSET page size controls"
      data-site-workspace-zoom-controls data-zoom-preference={preference.mode}>
      <button type="button" className={styles.zoomButton} onClick={() => changeScale(-WEBSITE_SCALE_STEP)}
        disabled={scale <= WEBSITE_MIN_MANUAL_SCALE} aria-haspopup="dialog" aria-expanded={showZoom} aria-label="Zoom out" data-tooltip="Zoom out">−</button>
      <button type="button" className={styles.zoomValue} onClick={() => { setShowIntro(false); setPreference({ mode: 'auto' }); setShowZoom(true); }}
        aria-label={`${preference.mode === 'auto' ? 'Automatic page size' : 'Page size'} ${percentage} percent. Return to automatic sizing.`}
        title={preference.mode === 'auto' ? 'Page size is automatic' : 'Return to automatic page size'}>{percentage}%</button>
      <button type="button" className={styles.zoomButton} onClick={() => changeScale(WEBSITE_SCALE_STEP)}
        disabled={scale >= WEBSITE_MAX_MANUAL_SCALE} aria-haspopup="dialog" aria-expanded={showZoom} aria-label="Zoom in" data-tooltip="Zoom in">+</button>
      {showIntro && !showPinchGuide ? <span className={styles.introNote} role="status">Page size adjusts automatically. Use − or + if needed.</span> : null}
    </div>
  );

  // Keep the replay and fit actions at touch size even when the canvas is very small.
  const zoomDialog = showZoom ? (
    <dialog ref={zoomDialogRef} className={styles.zoomDialog} data-phone-zoom={isPhone ? '' : undefined}
      aria-labelledby="website-zoom-title" onCancel={() => setShowZoom(false)}
      onClick={(event) => { if (event.target === event.currentTarget) setShowZoom(false); }}>
      <div className={styles.zoomPanel}>
        <div className={styles.zoomHeading}>
          <h2 id="website-zoom-title">Adjust page size</h2>
          <button type="button" className={styles.zoomClose} data-modal-close="true" aria-label="Close page size" onClick={() => setShowZoom(false)}>×</button>
        </div>
        <div className={styles.zoomStepper} role="group" aria-label="Adjust page size">
          <button type="button" className={styles.stepButton} onClick={() => changeScale(-WEBSITE_SCALE_STEP)}
            disabled={scale <= WEBSITE_MIN_MANUAL_SCALE} aria-label="Decrease page size">−</button>
          <output className={styles.zoomReadout} aria-live="polite">{percentage}%</output>
          <button type="button" className={styles.stepButton} onClick={() => changeScale(WEBSITE_SCALE_STEP)}
            disabled={scale >= WEBSITE_MAX_MANUAL_SCALE} aria-label="Increase page size">+</button>
        </div>
        <input id="website-zoom-slider" className={styles.zoomSlider} type="range"
          aria-labelledby="website-zoom-title"
          style={{ '--zoom-fill': `${100 * (percentage / 100 - WEBSITE_MIN_MANUAL_SCALE) / (WEBSITE_MAX_MANUAL_SCALE - WEBSITE_MIN_MANUAL_SCALE)}%` } as CSSProperties}
          min={WEBSITE_MIN_MANUAL_SCALE * 100} max={WEBSITE_MAX_MANUAL_SCALE * 100} step="1"
          value={percentage} aria-valuetext={`${percentage} percent`}
          onChange={(event) => setPreference({ mode: 'manual', scale: Number(event.target.value) / 100 })} />
        <button type="button" className={styles.fitButton} onClick={fitToScreen}>
          <svg aria-hidden="true" width="1.2em" height="1.2em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5" />
          </svg>
          Fit to screen
        </button>
        {isPhone && <div className={styles.phoneOptions}>
          <button type="button" className={styles.replayGuide} onClick={() => playPinchGuide(true)}>
            Replay zoom guide
          </button>
          {rotation.current?.locked && <button type="button" className={styles.replayGuide} data-follow-phone
            onClick={() => { rotation.current?.followPhone(); setShowZoom(false); }}>
            Use phone rotation
          </button>}
        </div>}
      </div>
    </dialog>
  ) : null;

  const landscapeEntry = showLandscapeEntry && typeof document !== 'undefined' ? createPortal(
    <section
      ref={landscapeDialogRef}
      className={styles.landscapeGate}
      role="dialog"
      aria-modal="true"
      aria-labelledby="aim4price-landscape-title"
      aria-describedby="aim4price-landscape-description"
      tabIndex={-1}
      data-mobile-landscape-entry
    >
      <div className={styles.landscapePanel}>
        <div data-modal-close-row style={{ justifyContent: 'flex-end' }}>
          <button type="button" data-modal-close="true" aria-label="Close rotation prompt and continue in portrait" onClick={() => finishEntry('dismissed')} />
        </div>
        <Image
          src="/brand/atasset-wordmark.png"
          alt="atASSET"
          width={540}
          height={221}
          priority
          className={styles.landscapeLogo}
        />
        <h2 id="aim4price-landscape-title" className={styles.landscapeTitle}>A wider view. <br />Better insights.</h2>
        <p id="aim4price-landscape-description" className={styles.landscapeDescription}>
          atASSET is a data-rich platform. Rotate your phone to comfortably view detailed asset information, tables and reports.
        </p>

        <svg className={styles.landscapeRotateStage} viewBox="0 0 160 154" aria-hidden="true" focusable="false">
          <g transform="translate(160 0) scale(-1 1)" fill="none" stroke="#5ac997" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M41 23Q80 -6 122 26l-16 -1m16 1-6 -15" />
            <path d="M119 131Q80 160 38 128l16 1m-16 -1 6 15" />
          </g>
          <g className={styles.landscapePhone}>
            <rect x="10" y="45" width="140" height="64" rx="12" fill="white" stroke="#07533e" strokeWidth="3" />
            <path d="M18 69v16" stroke="#07533e" strokeWidth="3" strokeLinecap="round" />
            <rect x="25" y="51" width="118" height="52" rx="7" fill="#ebf8f2" />
            <path d="M34 95V83h7v12zm11 0V75h7v20zm11 0V80h7v15z" fill="#60c79e" />
            <path d="M67 95V61h7v34z" fill="#139362" />
            <rect x="85" y="58" width="52" height="10" rx="3" fill="#60bc98" />
            <path d="M88 75h21m12 0h13M88 84h14m19 0h13M88 93h19m14 0h13" stroke="#8bbcad" strokeWidth="3" strokeLinecap="round" />
          </g>
        </svg>

        <button type="button" className={styles.rotateButton} onClick={rotateScreen} aria-label="Click here to rotate screen"
          aria-busy={rotationState === 'turning'}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path transform="translate(24 0) scale(-1 1)" d="M21 10a9 9 0 1 0 0 5M21 4v6h-6" />
          </svg>
          <span role="status">{rotationState === 'turning' ? 'Rotating…' : rotationState === 'manual' ? 'Turn phone sideways' : 'Click here'}</span>
        </button>
        <button type="button" className={styles.portraitButton} onClick={() => finishEntry('portrait')}>
          Stay in portrait
        </button>
      </div>
    </section>,
    document.body,
  ) : null;

  return <WebsiteCanvasContext.Provider value={true}>
    <div className={styles.viewport} data-website-viewport data-phone-pan={isPhone && scale > automaticScale ? '' : undefined}>
      <AppViewportBackground />
      <div ref={canvasRef} className={styles.canvas} style={canvasStyle}
        data-phone-orientation={phoneOrientation ?? undefined}
        data-phone-initial={!loaded ? '' : undefined}
        data-magnified={scale > automaticScale + .001 ? '' : undefined}
        data-website-canvas data-website-scale={scale}>
        {(!qrScan || readyScan === pathname) && <>{children}</>}
        {footer}
        <div id={WEBSITE_OVERLAY_ROOT_ID}>
          {isPhone && zoomDialog ? createPortal(zoomDialog, document.body) : zoomDialog}
        </div>
        {controlHost ? createPortal(controls, controlHost) : null}
      </div>
    </div>
    {landscapeEntry}
    {showActions && createPortal(
      <div ref={actionsRef} className={styles.phoneActions} data-phone-actions
        style={actionHost ? { zoom: 1 / scale } : undefined}>
        {!editorOpen && !actionHost && isInstallPage(pathname) && <PhoneInstallInvite />}
        {rotationState === 'idle' && zoomHint && <span role="status" className={styles.turnHint}>{zoomHint}</span>}
        {rotationState !== 'idle' && <span role="status" className={styles.turnHint}>
          {rotationState === 'turning' ? 'Rotating…' : rotationState === 'manual'
            ? (target === 'landscape' ? 'Turn your phone sideways' : 'Turn your phone upright')
            : rotationState === 'landscape' ? 'Landscape view' : 'Portrait view'}
        </span>}
        <button type="button" className={styles.phoneAction} data-floating-rotate data-compact={compact || showFit ? '' : undefined} aria-busy={rotationState === 'turning'}
          aria-label={`Rotate to ${target}`} title={`Rotate to ${target}`} onClick={rotateScreen}>
          {/* Restart the ring on each turn without replacing the focused button. */}
          <i key={target} aria-hidden="true" className={styles.controlPulse} />
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <g transform={target === 'portrait' ? 'translate(24 0) rotate(90)' : undefined}>
              <rect x="8" y="3" width="10" height="18" rx="2.5"/><path d="M12 18h2"/>
            </g>
            {target === 'landscape' ? <path d="M6 4Q2 6 2 12m-1.5-2 1.5 2 2.5-2"/> : <path d="M15 2q5 0 7 4m-4 0h4V2"/>}
          </svg>
          {!showFit && <span>Rotate to {target}</span>}
        </button>
        {showFit && <button type="button" className={styles.phoneAction} data-floating-fit onClick={fitToScreen}>
          {phoneOrientation === 'portrait' && scale >= automaticScale * 1.75 &&
            <i aria-hidden="true" className={styles.controlPulse} />}
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5M3 4l6 6m12 10-6-6" />
          </svg>
          Fit to screen
        </button>}
      </div>,
      actionHost ?? document.body,
    )}
    {showPinchGuide && createPortal(
      <div ref={pinchStageRef} className={styles.pinchStage}>
        <div className={styles.pinchGuide} role="status" data-pinch-guide>
          <svg viewBox="0 0 180 86" aria-hidden="true" focusable="false">
            <g className={styles.pinchChart}>
              <rect x="67" y="16" width="46" height="40" rx="6" fill="#e0f6ec" />
              <path d="M75 48V37h7v11zm11 0V25h7v23zm11 0V31h7v17z" fill="#20976d" />
            </g>
            {[false, true].map(right => (
              <g key={String(right)} transform={right ? 'translate(180 0) scale(-1 1)' : undefined}>
                <path className={styles.pinchArrow} d="M48 20H21l7-7m-7 7 7 7" fill="none" stroke="#137554" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                <g className={styles.fingertip}>
                  <circle cx="60" cy="46" r="13" fill="#6fdcb2" opacity=".45" />
                  <path d="M28 73l26-31a7 7 0 0 1 11 9L47 79" fill="white" stroke="#07533e" strokeWidth="3" strokeLinecap="round" />
                  <path d="M55 51l3-4" stroke="#72c9a6" strokeWidth="5" strokeLinecap="round" />
                </g>
              </g>
            ))}
          </svg>
          <strong>Zoom in and out</strong>
          <span>Spread two fingers to zoom in.<br />Pinch to zoom out.</span>
        </div>
      </div>,
      document.body,
    )}
  </WebsiteCanvasContext.Provider>;
}
