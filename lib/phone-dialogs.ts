import { WEBSITE_PHONE_SHORT_SIDE_MAX } from './website-canvas';

const dialogSelector = '[role="dialog"],[role="alertdialog"],dialog[open],[data-website-overlay]';

// Remember scrolling only within a continuous stack of related screens. Do not
// retain field values or carry a closed workflow's position into the next visit.
export function installPhoneDialogs() {
  if (!(navigator.maxTouchPoints || matchMedia('(pointer: coarse)').matches) ||
    Math.min(screen.width || innerWidth, screen.height || innerHeight) > WEBSITE_PHONE_SHORT_SIDE_MAX) return;
  type Position = { path: number[]; name: string; x: number; y: number };
  const positions = new Map<string, Map<string, Position>>();
  let frame = 0;
  let backdrop: Element | null = null;
  const root = document.documentElement;
  root.dataset.phoneUi = '';

  function key(dialog: Element) {
    const label = dialog.getAttribute('aria-label') || dialog.querySelector('h1,h2,h3,[role=heading]')?.textContent;
    return label && [location.pathname, dialog.id || dialog.className, label].join('|');
  }
  function remember(event: Event) {
    const item = event.target;
    if (!(item instanceof HTMLElement) || item.matches('input, textarea') || root.hasAttribute('data-phone-editing')) return;
    const dialog = item.closest(dialogSelector);
    if (!dialog) return;
    const id = key(dialog);
    if (!id) return;
    const path: number[] = [];
    for (let node: Element | null = item; node && node !== dialog; node = node.parentElement) {
      if (node.parentElement) path.unshift(Array.prototype.indexOf.call(node.parentElement.children, node));
    }
    const items = positions.get(id) ?? new Map<string, Position>();
    if (item.scrollTop || item.scrollLeft) {
      items.set(path.join('.'), { path, name: item.className, x: item.scrollLeft, y: item.scrollTop });
    } else items.delete(path.join('.'));
    if (items.size) positions.set(id, items);
    else positions.delete(id);
  }
  function restore() {
    frame = 0;
    const dialogs = document.querySelectorAll(dialogSelector);
    if (!dialogs.length) positions.clear();
    if (!positions.size || root.hasAttribute('data-phone-editing')) return;
    for (const dialog of dialogs) {
      const id = key(dialog);
      const saved = id && positions.get(id);
      if (!saved || !dialog.getClientRects().length) continue;
      for (const { path, name, x, y } of saved.values()) {
        let item: Element | undefined = dialog;
        for (const index of path) item = item?.children[index];
        if (item && !item.scrollTop && !item.scrollLeft && item.className === name) {
          item.scrollTo({ top: y, left: x, behavior: 'instant' });
        }
      }
    }
  }
  const changes = new MutationObserver(records => {
    if (!positions.size || frame) return;
    for (const record of records) {
      for (const node of [...record.addedNodes, ...record.removedNodes]) {
        if (node instanceof Element && (node.matches(dialogSelector) || node.querySelector(dialogSelector))) {
          frame = requestAnimationFrame(restore);
          return;
        }
      }
    }
  });
  changes.observe(document.body, { childList: true, subtree: true });

  // The first backdrop tap while entering a value should put the keyboard
  // away, without the follow-up mouse/click dismissing the underlying form.
  function guard(event: MouseEvent) {
    const target = event.target;
    if (event.type === 'pointerdown') {
      backdrop = null;
      const field = document.activeElement;
      if (!root.hasAttribute('data-phone-editing') || !(target instanceof HTMLElement) || !(field instanceof HTMLElement)) return;
      const layer = field.closest('[data-keyboard-open]');
      if (!layer) return;
      const shade = target.parentElement === layer && target.matches('[data-website-overlay]:empty, [data-download-shade]');
      if (target !== layer && !shade) return;
      backdrop = target;
      field.blur();
    }
    if (backdrop && target === backdrop && !(event.type === 'click' && !event.detail)) {
      event.stopImmediatePropagation();
      if (event.type === 'click') backdrop = null;
    }
  }
  const events = ['pointerdown', 'mousedown', 'mouseup', 'pointerup', 'click'] as const;
  for (const name of events) window.addEventListener(name, guard, true);
  document.addEventListener('scroll', remember, true);
  return () => {
    changes.disconnect();
    cancelAnimationFrame(frame);
    document.removeEventListener('scroll', remember, true);
    for (const name of events) window.removeEventListener(name, guard, true);
    delete root.dataset.phoneUi;
  };
}
