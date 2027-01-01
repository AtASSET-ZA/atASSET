// The website canvas can be magnified and panned independently of the browser.
// Test the actual controls at the current scale, including the carousel's Play
// button. Keep the full label when there's room, then try a compact target.
export function keepContactClear(contact: HTMLElement) {
  const canvas = contact.closest('[data-website-canvas]');
  const stage = document.querySelector('[data-home-step], [data-subscriptions]');
  if (!stage || !canvas) return;

  let frame = 0;
  let lift = 0;
  const place = () => {
    frame = 0;
    const rect = contact.getBoundingClientRect();
    if (!rect.width) return;
    const bottom = rect.bottom + lift;
    const gap = 8;
    const targets = Array.from(stage.querySelectorAll('a, button, summary, li'))
      .filter(el => !contact.contains(el))
      .map(el => el.getBoundingClientRect())
      .filter(r => r.width && r.height && r.left < rect.right + gap && r.right > rect.right - 160 - gap);
    const compact = canvas.getAttribute('data-phone-orientation') === 'landscape' ||
      targets.some(r => r.right > rect.right - 145 - gap && r.top < bottom + gap && r.bottom > bottom - 46 - gap);
    // Work upwards through controls sharing the right gutter. The offset is
    // always relative to the original bottom inset, so zooming out restores it.
    let edge = bottom;
    if (compact) {
      for (const r of targets.sort((a, b) => b.bottom - a.bottom)) {
        if (r.right > rect.right - 44 - 4 && r.top < edge + gap && r.bottom > edge - 44 - gap) {
          edge = r.top - gap;
        }
      }
    }
    lift = edge >= 52 ? Math.round(bottom - edge) : 0;
    // The labelled channel list is wider than the trigger. Reserve it only
    // when it clears the controls above, otherwise use the narrow icon list.
    const icons = targets.some(r => r.bottom > bottom - lift - 160 && r.top < bottom - lift - 46);
    const row = !compact && targets.some(r => r.right > rect.right - 50 &&
      r.bottom > bottom - 160 && r.top < bottom - 46);
    // A lifted button can be near the top of a short, magnified screen.
    contact.toggleAttribute('data-contact-below', !row && bottom - lift < 154);
    contact.toggleAttribute('data-contact-row', row);
    contact.toggleAttribute('data-contact-icons', icons && !row);
    contact.toggleAttribute('data-contact-compact', compact);
    contact.style.setProperty('--contact-lift', lift + 'px');
  };
  function schedule() {
    if (!frame) frame = requestAnimationFrame(place);
  }
  const size = new ResizeObserver(schedule);
  size.observe(stage);
  size.observe(contact);
  const zoom = new MutationObserver(schedule);
  zoom.observe(canvas, { attributes: true, attributeFilter: ['data-website-scale', 'data-phone-orientation'] });
  window.addEventListener('resize', schedule);
  window.addEventListener('scroll', schedule, true);
  stage.addEventListener('animationend', schedule);
  place();
  return () => {
    size.disconnect();
    zoom.disconnect();
    window.removeEventListener('resize', schedule);
    window.removeEventListener('scroll', schedule, true);
    stage.removeEventListener('animationend', schedule);
    cancelAnimationFrame(frame);
  };
}
