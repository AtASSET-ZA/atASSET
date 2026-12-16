const scrollable = (value: string) => /^(auto|scroll|overlay)$/.test(value);
const page = '.appRoot, [data-website-viewport], [data-website-canvas]';
const peaks = ['#dc2626', '#ea730c', '#159454'];

function pulse(el: HTMLElement, vertical: boolean, horizontal: boolean, done: () => void) {
  const css = getComputedStyle(el);
  const yEdge = vertical && el.offsetWidth - el.clientWidth
    - parseFloat(css.borderLeftWidth) - parseFloat(css.borderRightWidth) < 2;
  const xEdge = horizontal && el.offsetHeight - el.clientHeight
    - parseFloat(css.borderTopWidth) - parseFloat(css.borderBottomWidth) < 2;
  const thumb = css.getPropertyValue('--modal-scrollbar-thumb').trim() || '#648e7d';
  const shadow = css.boxShadow;
  // Two beats per colour. Overlay scrollbars get a narrow cue without changing layout.
  const frames = [null, ...peaks.flatMap(c => [c, null, c, null])].map(peak => {
    const colour = peak || 'transparent';
    const edges = [
      yEdge && `inset ${css.direction === 'rtl' ? 4 : -4}px 0 ${colour}`,
      xEdge && `inset 0 -4px ${colour}`,
    ].filter(Boolean);
    if (edges.length && shadow !== 'none') edges.push(shadow);
    return {
      easing: 'ease-in-out',
      '--scroll-cue': peak || thumb,
      ...(edges.length && {boxShadow: edges.join(', ')}),
    };
  });
  el.setAttribute('data-scroll-cue', '');
  const animation = el.animate(frames, {duration: 6000});
  const controller = new AbortController();
  const options = {signal: controller.signal, passive: true, capture: true};
  const stop = () => {
    controller.abort();
    animation.cancel();
    el.removeAttribute('data-scroll-cue');
    done();
  };
  const scope = el.closest('[role="dialog"],dialog') || el;
  for (const event of ['pointerdown', 'touchstart', 'wheel', 'keydown', 'click']) {
    scope.addEventListener(event, stop, options);
  }
  el.addEventListener('scrollbarpress', stop, options);
  el.addEventListener('scroll', stop, options);
  animation.onfinish = stop;
  return stop;
}

/** Observe internal scroll containers only. Never animate the document scrollbar. */
export function installScrollCues() {
  if (!Element.prototype.animate || !window.IntersectionObserver || !window.ResizeObserver) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const tracked = new Set<HTMLElement>();
  const visible = new Set<HTMLElement>();
  const shown = new WeakSet<HTMLElement>();
  const active = new Map<HTMLElement, () => void>();
  const pending = new Set<HTMLElement>();
  let frame = 0;

  function forget(el: HTMLElement) {
    active.get(el)?.();
    tracked.delete(el);
    visible.delete(el);
    visibility.unobserve(el);
    sizes.unobserve(el);
  }

  function measure() {
    frame = 0;
    for (const el of pending) {
      if (!el.isConnected || el === document.scrollingElement || el.matches(page)) {
        if (tracked.has(el)) forget(el);
        continue;
      }
      const css = getComputedStyle(el);
      const y = scrollable(css.overflowY);
      const x = scrollable(css.overflowX);
      if (!x && !y) {
        if (tracked.has(el)) forget(el);
        continue;
      }
      if (!tracked.has(el)) {
        tracked.add(el);
        visibility.observe(el);
        sizes.observe(el);
      }
      const vertical = y && el.scrollHeight > el.clientHeight + 1;
      const horizontal = x && el.scrollWidth > el.clientWidth + 1;
      if (!visible.has(el) || !el.clientWidth || !el.clientHeight || css.visibility !== 'visible'
          || (!vertical && !horizontal) || reduced.matches) {
        active.get(el)?.();
        continue;
      }
      if (shown.has(el)) continue;
      shown.add(el);
      if (el.scrollTop || el.scrollLeft) continue;
      active.set(el, pulse(el, vertical, horizontal, () => active.delete(el)));
    }
    pending.clear();
  }

  function queue(node: Node | null) {
    if (!(node instanceof HTMLElement) || node === document.body || node === document.documentElement) return;
    pending.add(node);
    if (!frame) frame = requestAnimationFrame(measure);
  }
  function scan(node: Node) {
    if (!(node instanceof HTMLElement)) return;
    queue(node);
    node.querySelectorAll('*').forEach(queue);
  }
  function ancestors(node: Node | null) {
    for (let element = node; element; element = element.parentElement) queue(element);
  }
  const visibility = new IntersectionObserver(entries => {
    for (const {target, isIntersecting} of entries) {
      if (!(target instanceof HTMLElement) || !tracked.has(target)) continue;
      if (isIntersecting) visible.add(target);
      else visible.delete(target);
      queue(target);
    }
  });
  const sizes = new ResizeObserver(entries => entries.forEach(entry => queue(entry.target)));
  // Batch local changes, including portals and late-loaded content, into one layout read pass.
  const changes = new MutationObserver(records => {
    let removed = false;
    for (const record of records) {
      ancestors(record.target);
      record.addedNodes.forEach(scan);
      if (record.removedNodes.length) removed = true;
    }
    if (removed) for (const el of tracked) if (!el.isConnected) forget(el);
  });
  changes.observe(document.body, {subtree: true, childList: true, characterData: true,
    attributes: true, attributeFilter: ['class', 'style', 'hidden', 'open']});
  // ResizeObserver handles existing panes. Discover new responsive overflow once resizing settles.
  let resizeTimer = 0;
  const refresh = () => {
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => scan(document.body), 150);
  };
  const content = (event: Event) => { if (event.target instanceof Node) ancestors(event.target); };
  const motion = () => tracked.forEach(queue);
  window.addEventListener('resize', refresh);
  document.addEventListener('input', content, true);
  document.addEventListener('load', content, true);
  if (typeof reduced.addEventListener === 'function') reduced.addEventListener('change', motion);
  else reduced.addListener?.(motion);
  scan(document.body);
  return () => {
    changes.disconnect();
    visibility.disconnect();
    sizes.disconnect();
    clearTimeout(resizeTimer);
    cancelAnimationFrame(frame);
    active.forEach(stop => stop());
    window.removeEventListener('resize', refresh);
    document.removeEventListener('input', content, true);
    document.removeEventListener('load', content, true);
    if (typeof reduced.removeEventListener === 'function') reduced.removeEventListener('change', motion);
    else reduced.removeListener?.(motion);
  };
}
