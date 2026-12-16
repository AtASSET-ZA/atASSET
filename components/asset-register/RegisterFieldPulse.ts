import styles from './RegisterFieldPulse.module.css';

let clearActive: (() => void) | undefined;

/** Highlight only the destination of a register shortcut. Focusing it is the editor's job. */
export function pulseRegisterField(element: HTMLElement | null | undefined): void {
  if (!element?.isConnected) return;
  clearActive?.();
  const target = element.closest<HTMLElement>('[data-value-input-surface]') ?? element;
  const scope = target.closest('[role="dialog"], dialog') ?? target;
  const controller = new AbortController();
  const stop = () => {
    controller.abort();
    window.clearTimeout(timer);
    target.classList.remove(styles.target);
    target.removeAttribute('data-register-pulse');
    clearActive = undefined;
  };
  clearActive = stop;
  target.setAttribute('data-register-pulse', '');
  target.classList.add(styles.target);
  const timer = window.setTimeout(stop, 6000);
  for (const event of ['pointerdown', 'touchstart', 'click', 'keydown', 'input', 'change']) {
    scope.addEventListener(event, stop, {capture: true, passive: true, signal: controller.signal});
  }
}
