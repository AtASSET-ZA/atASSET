// Only fit repeated choices. Mixed forms, tables and existing WholeRowGrid
// menus retain their own scrolling and keyboard behaviour.
const dialogs = '[role="dialog"],dialog[open],[aria-modal=true],[role="alertdialog"]';
const option = 'button,label,[role="button"],[role="option"],[role="checkbox"],[data-asset-choice-row]';
const scrolls = (el: HTMLElement) => /^(auto|scroll)$/.test(getComputedStyle(el).overflowY);

function candidates(dialog: HTMLElement) {
  const lists = new Set(dialog.querySelectorAll<HTMLElement>('[data-modal-rows],[data-asset-choice-list],[role="listbox"]'));
  for (const item of dialog.querySelectorAll<HTMLElement>(option + ',li,article')) {
    const parent = item.parentElement;
    if (!parent || parent === dialog || lists.has(parent) || parent.children.length < 2 ||
        parent.closest('footer,[data-scroll-rows],[data-modal-rows],[data-asset-choice-list]')) continue;
    if (parent.firstElementChild !== item || getComputedStyle(item).scrollSnapAlign !== 'none') continue;
    const style = getComputedStyle(parent);
    if (style.display === 'flex' && style.flexDirection !== 'column') continue;
    if (!scrolls(parent) && style.display !== 'grid' && !parent.matches('ul,ol')) continue;
    if (Array.from(parent.children).every(child =>
      child.matches(option) || (child.matches('li,article') && child.querySelector(option))) &&
      !parent.querySelector('textarea,select,input:not([type=checkbox],[type=radio])')) lists.add(parent);
  }
  return [...lists].filter(list => list.closest(dialogs) === dialog && !list.closest('[data-scroll-rows]'));
}

function fit(list: HTMLElement, dialog: HTMLElement) {
  const rows = Array.from(list.children).filter((child): child is HTMLElement =>
    child instanceof HTMLElement && child.offsetHeight > 0);
  if (list.querySelector('[data-keyboard-flow]') || rows.length < 2 || !list.clientWidth) return;
  let pane = list;
  while (pane !== dialog && pane.parentElement && !scrolls(pane)) pane = pane.parentElement;
  if (getComputedStyle(pane).scrollSnapType !== 'none' || !scrolls(pane) || pane.scrollHeight <= pane.clientHeight + 1) return;
  const nested = pane !== list;
  const available = nested ? list.offsetHeight - (pane.scrollHeight - pane.clientHeight) : pane.clientHeight;
  const style = getComputedStyle(list);
  const gap = parseFloat(style.rowGap) || 0;
  const border = list.offsetHeight - list.clientHeight;
  const inset = Math.min(gap / 2, 6);
  const room = available - (nested ? border : 0) - 2 * inset;
  // Layout pixels remain independent of the website canvas transform.
  const tallestRow = () => rows.reduce((max, row) => Math.max(max, row.offsetHeight), 0);
  // Round up so fractional row heights don't accumulate into a clipped last row.
  const height = tallestRow() + 1;
  const count = Math.floor((room + gap) / (height + gap));
  if (count < 1 || !height) return;
  const size = count * (height + gap) - gap + border + 2 * inset;
  list.style.setProperty('--fit-height', size + 'px');
  list.style.setProperty('--fit-row', height + 'px');
  list.style.setProperty('--fit-inset', inset + 'px');
  list.setAttribute('data-fitted-rows', '');
  // A scrollbar or wrapped label can change the intrinsic height.
  const tallest = tallestRow();
  if (tallest > height) {
    const visible = Math.floor((room + gap) / (tallest + gap));
    if (!visible) { clear(list); return; }
    list.style.setProperty('--fit-height', (visible * (tallest + gap) - gap + border + 2 * inset) + 'px');
    list.style.setProperty('--fit-row', tallest + 'px');
  }
}

function clear(list: HTMLElement) {
  list.removeAttribute('data-fitted-rows');
  for (const key of ['--fit-height','--fit-row','--fit-inset']) list.style.removeProperty(key);
}

export function installModalRows() {
  if (!window.ResizeObserver) return;
  const active = new Set<HTMLElement>();
  let frame = 0;
  function queue() {
    if (!frame) frame = requestAnimationFrame(refresh);
  }
  const sizes = new WeakMap<Element, string>();
  const size = (el: Element) => el.clientWidth + '/' + el.clientHeight;
  const resize = new ResizeObserver(entries => {
    if (entries.some(({target}) => sizes.get(target) !== size(target))) queue();
  });
  function watch(el: HTMLElement) {
    sizes.set(el, size(el));
    resize.observe(el);
  }
  function refresh() {
    frame = 0;
    resize.disconnect();
    const positions = new Map<HTMLElement, number>();
    for (const list of active) {
      positions.set(list, list.scrollTop);
      clear(list);
    }
    active.clear();
    for (const dialog of document.querySelectorAll<HTMLElement>(dialogs)) {
      for (const list of candidates(dialog)) {
        const position = positions.get(list) ?? list.scrollTop;
        fit(list, dialog);
        if (list.hasAttribute('data-fitted-rows')) {
          active.add(list);
          list.scrollTop = position;
          const focus = document.activeElement;
          if (focus instanceof HTMLElement && list.contains(focus) && list.dataset.modalRows === 'work' && !positions.has(list)) focus.scrollIntoView({block:'nearest'});
        }
        watch(list);
        for (const row of Array.from(list.children)) if (row instanceof HTMLElement) watch(row);
        if (list.parentElement) watch(list.parentElement);
      }
      watch(dialog);
    }
  }
  const changes = new MutationObserver(records => {
    if (records.some(r => (r.target instanceof Element ? r.target : r.target.parentElement)?.closest(dialogs)
      || Array.from(r.addedNodes).some(n => n instanceof Element && (n.matches(dialogs) || n.querySelector(dialogs))))
      || [...active].some(list => !list.isConnected)) queue();
  });
  changes.observe(document.body, {subtree:true, childList:true, characterData:true, attributes:true,
    attributeFilter:['hidden','open','class','aria-expanded']});
  window.addEventListener('resize', queue);
  window.visualViewport?.addEventListener('resize', queue);
  document.fonts?.addEventListener('loadingdone', queue);
  refresh();
  return () => {
    changes.disconnect();
    resize.disconnect();
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', queue);
    window.visualViewport?.removeEventListener('resize', queue);
    document.fonts?.removeEventListener('loadingdone', queue);
    active.forEach(clear);
  };
}
