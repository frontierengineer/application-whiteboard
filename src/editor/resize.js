// Drag the left edge of a right-side panel to resize it. Width is remembered per panel.
import { storage, tell } from './host.js';

export function makeResizable(el, key, { min = 260, onResize } = {}) {
  const store = `wb.width.${key}`;
  const max = () => Math.max(min, Math.round(window.innerWidth * 0.7));
  const apply = w => { el.style.width = Math.min(max(), Math.max(min, Math.round(w))) + 'px'; };
  const saved = Number(storage.getItem(store));
  if (saved) apply(saved);

  const handle = document.createElement('div');
  handle.className = 'resize-handle';
  tell(handle, 'resize.handle');
  // Panels rebuild their innerHTML: put the handle back whenever it goes missing.
  const ensure = () => { if (handle.parentNode !== el) el.prepend(handle); };
  new MutationObserver(ensure).observe(el, { childList: true });
  ensure();

  handle.addEventListener('pointerdown', ev => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    handle.setPointerCapture(ev.pointerId);
    const startX = ev.clientX, startW = el.getBoundingClientRect().width;
    document.body.classList.add('resizing');
    const move = e => { apply(startW + (startX - e.clientX)); onResize?.(); };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      document.body.classList.remove('resizing');
      storage.setItem(store, String(Math.round(el.getBoundingClientRect().width)));
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  });
  handle.addEventListener('dblclick', () => {
    el.style.width = ''; storage.removeItem(store); onResize?.();
  });
  window.addEventListener('resize', () => { if (el.style.width) apply(parseFloat(el.style.width)); });
}
