// Docs panel: markdown documentation for a node or edge (its "doc" field).
// Edit as markdown or preview as HTML; the last mode used is remembered.

import { Marked } from 'marked';
import { esc } from '../core/render.js';
import { icon } from './icons.js';
import { storage, say, info } from './host.js';

const md = new Marked({ gfm: true, breaks: true });
// Raw HTML in the markdown is shown as text, never injected.
md.use({ renderer: { html: (token) => esc(token.text ?? token.raw ?? '') } });

export function createDocs({ getBoard, commit, onClose }) {
  const root = document.getElementById('docs');
  const st = {
    id: null,
    mode: storage.getItem('wb.docMode') === 'edit' ? 'edit' : 'preview',
    timer: null,
  };

  const record = () => (st.id ? getBoard().get(st.id) : null);

  /**
   * Show docs for a node or edge, in the remembered mode. `write` (Add docs)
   * opens an empty doc in the editor without changing the remembered mode.
   */
  function open(id, { write = false, focus = true } = {}) {
    if (st.id !== id) flush();
    st.id = id;
    st.mode = storage.getItem('wb.docMode') === 'edit' ? 'edit' : 'preview';
    if (write && !record()?.data.doc) st.mode = 'edit';
    root.hidden = false;
    draw();
    if (focus && st.mode === 'edit') root.querySelector('textarea')?.focus();
  }

  function close() {
    flush();
    st.id = null;
    root.hidden = true;
    onClose?.();
  }

  const isOpen = () => !root.hidden;

  function setMode(mode, redraw = true) {
    flush();
    st.mode = mode;
    storage.setItem('wb.docMode', mode);
    if (redraw) draw();
  }

  /** Write pending text to the board. */
  function flush() {
    clearTimeout(st.timer);
    st.timer = null;
    const ta = root.querySelector('textarea');
    const rec = record();
    if (!ta || !rec) return;
    const value = ta.value.replace(/\s+$/, '');
    if ((rec.data.doc ?? '') === value) return;
    // Our own save: the panel already shows this text, so don't redraw it.
    st.saving = true;
    try { commit((b) => b.update(rec, { doc: value || null })); } finally { st.saving = false; }
    st.drawn = signature();
  }

  /** Redraw after outside changes, unless the user is typing. */
  function refresh() {
    if (!isOpen() || st.saving) return;
    if (!record()) { close(); return; }
    if (document.activeElement === root.querySelector('textarea')) return;
    if (signature() === st.drawn) return; // nothing it shows has changed
    draw();
  }

  function signature() {
    const rec = record();
    return rec ? JSON.stringify([st.id, st.mode, rec.data.doc ?? '', rec.data.label ?? '', rec.kind === 'edge' ? [rec.data.from, rec.data.to] : 0]) : '';
  }

  function draw() {
    const rec = record();
    if (!rec) return;
    st.drawn = signature();
    const title = rec.data.label ?? (rec.kind === 'edge' ? `${rec.data.from} → ${rec.data.to}` : rec.id);
    const text = rec.data.doc ?? '';
    const noLabel = rec.kind === 'edge' && !rec.data.label;
    root.innerHTML = `
      <header>
        <div class="doc-title"><span class="kind">${rec.kind}</span><b>${esc(title)}</b></div>
        <div class="seg">
          <button data-mode="edit" class="${st.mode === 'edit' ? 'on' : ''}"${info('docs.edit')}>${say('docs.edit')}</button>
          <button data-mode="preview" class="${st.mode === 'preview' ? 'on' : ''}"${info('docs.preview')}>${say('docs.preview')}</button>
        </div>
        <button class="icon-btn" data-close${info('docs.close')}>${icon('x', 16)}</button>
      </header>
      ${noLabel ? `<div class="doc-note">${say('docs.no_label')}</div>` : ''}
      ${st.mode === 'edit'
        ? `<textarea spellcheck="true" placeholder="${say('docs.placeholder')}"${info('docs.text')}>${esc(text)}</textarea>`
        : `<article class="md">${text.trim() ? md.parse(text) : `<p class="empty">${say('docs.none')} <a href="#" data-mode="edit"${info('docs.write')}>${say('docs.write')}</a></p>`}</article>`}`;
  }

  root.addEventListener('click', (ev) => {
    const m = ev.target.closest('[data-mode]');
    if (m) return setMode(m.dataset.mode);
    if (ev.target.closest('[data-close]')) return close();
    // Links in the preview open in a new tab.
    const a = ev.target.closest('article a[href]');
    if (a) { ev.preventDefault(); window.open(a.href, '_blank', 'noopener'); }
  });
  root.addEventListener('input', (ev) => {
    if (ev.target.tagName !== 'TEXTAREA') return;
    clearTimeout(st.timer);
    st.timer = setTimeout(flush, 800);
  });
  root.addEventListener('focusout', (ev) => { if (ev.target.tagName === 'TEXTAREA') flush(); });
  root.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.key === 'Escape') close();
    if ((ev.metaKey || ev.ctrlKey) && ev.key === 'Enter') setMode('preview');
  });

  return { open, close, isOpen, refresh, flush, get id() { return st.id; } };
}
