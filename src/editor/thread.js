// Discussion panel: the comments of one discussion, oldest at the top and the
// newest at the bottom, with a box to reply. Resolving deletes the discussion
// and all its comments.

import { Marked } from 'marked';
import { esc, timeAgo } from '../core/render.js';
import { icon } from './icons.js';
import { storage, say, info, ask, dressed } from './host.js';

const md = new Marked({ gfm: true, breaks: true });
md.use({ renderer: { html: (token) => esc(token.text ?? token.raw ?? '') } });

export function createThread({ getBoard, commit, onClose }) {
  const root = document.getElementById('thread');
  const st = { id: null, target: null, drawnList: '' };

  const board = () => getBoard();
  const record = () => (st.id ? board().find('discussion', st.id) : null);
  const author = () => storage.getItem('wb.author') || 'human';

  /** Open an existing discussion. */
  function open(id) {
    st.id = id;
    st.target = null;
    root.hidden = false;
    draw();
  }

  /** Start a new discussion on a node or edge (created when the first comment is posted). */
  function start(targetId) {
    st.id = null;
    st.target = targetId;
    root.hidden = false;
    draw();
    root.querySelector('textarea')?.focus();
  }

  function close() {
    st.id = null;
    st.target = null;
    root.hidden = true;
    onClose?.();
  }

  const isOpen = () => !root.hidden;

  function targetOf() {
    const id = st.id ? record()?.data.on : st.target;
    const r = id ? board().get(id) : null;
    if (!r) return { id, title: id || '' };
    const title = r.data.label ?? (r.kind === 'edge' ? `${r.data.from} → ${r.data.to}` : r.id);
    return { id, kind: r.kind, title };
  }

  function listHTML() {
    if (!st.id) return `<div class="empty">${say('thread.begin')}</div>`;
    const now = Date.now() / 1000;
    const comments = board().commentsOf(st.id);
    if (!comments.length) return `<div class="empty">${say('thread.none')}</div>`;
    return comments.map((c, i) => {
      const at = typeof c.data.at === 'number' ? new Date(c.data.at * 1000) : null;
      return `<div class="comment ${i === 0 ? 'first' : ''}">
        <div class="meta"><b>${esc(c.data.by || say('thread.unknown'))}</b>
          <span${at ? info('thread.at', { when: at.toLocaleString() }) : ''}>${esc(timeAgo(c.data.at, now))}</span></div>
        <div class="md">${md.parse(String(c.data.text ?? ''))}</div>
      </div>`;
    }).join('');
  }

  function draw() {
    const t = targetOf();
    root.innerHTML = `
      <header>
        <div class="doc-title"><span class="kind disc">${say('thread.kind')}</span><b>${esc(t.title)}</b></div>
        ${st.id ? `<button class="resolve" data-resolve${dressed('outline', 'small')}${info('thread.resolve')}>${say('thread.resolve')}</button>` : ''}
        <button class="icon-btn" data-close${info('thread.close')}>${icon('x', 16)}</button>
      </header>
      <div class="comments">${listHTML()}</div>
      <form class="composer">
        <textarea placeholder="${say(st.id ? 'thread.reply.placeholder' : 'thread.start.placeholder')}"${info('thread.text')}></textarea>
        <div class="row">
          <label>${say('thread.as')} <input name="author" value="${esc(author())}" spellcheck="false"${info('thread.as')}></label>
          <button type="submit"${dressed('primary')}${info(st.id ? 'thread.reply' : 'thread.start')}>${say(st.id ? 'thread.reply' : 'thread.start')}</button>
        </div>
      </form>`;
    st.drawnList = signature();
    scrollToEnd();
  }

  function signature() {
    if (!st.id) return '';
    return JSON.stringify(board().commentsOf(st.id).map((c) => [c.id, c.data.text, c.data.at, c.data.by]));
  }

  function scrollToEnd() {
    const list = root.querySelector('.comments');
    if (list) list.scrollTop = list.scrollHeight;
  }

  /** Re-render the comment list after outside changes, keeping the reply box. */
  function refresh() {
    if (!isOpen()) return;
    if (st.id && !record()) { close(); return; } // resolved somewhere else
    if (st.target && !board().get(st.target)) { close(); return; }
    if (signature() === st.drawnList) return;
    st.drawnList = signature();
    root.querySelector('.comments').innerHTML = listHTML();
    scrollToEnd();
  }

  function post() {
    const ta = root.querySelector('textarea');
    const text = ta.value.trim();
    if (!text) return;
    const by = root.querySelector('input[name=author]').value.trim() || 'human';
    storage.setItem('wb.author', by);
    const at = Math.floor(Date.now() / 1000);
    commit((b) => {
      if (!st.id) {
        st.id = b.uniqueId(`d-${st.target}`);
        b.add({ discussion: st.id, on: st.target });
        st.target = null;
      }
      b.add({ comment: b.uniqueId(`c-${at}`), on: st.id, by, at, text });
    });
    ta.value = '';
    draw();
    root.querySelector('textarea')?.focus();
  }

  async function resolve() {
    const rec = record();
    if (!rec) return;
    const n = board().commentsOf(rec.id).length;
    if (!await ask(say('thread.resolve.ask', { count: n }), say('thread.resolve'))) return;
    if (record() !== rec) return;
    commit((b) => b.remove(b.find('discussion', rec.id)));
    close();
  }

  root.addEventListener('click', (ev) => {
    if (ev.target.closest('[data-close]')) return close();
    if (ev.target.closest('[data-resolve]')) return resolve();
    const a = ev.target.closest('.md a[href]');
    if (a) { ev.preventDefault(); window.open(a.href, '_blank', 'noopener'); }
  });
  root.addEventListener('submit', (ev) => { ev.preventDefault(); post(); });
  root.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.key === 'Escape') close();
    if ((ev.metaKey || ev.ctrlKey) && ev.key === 'Enter') { ev.preventDefault(); post(); }
  });
  root.addEventListener('change', (ev) => {
    if (ev.target.name === 'author') storage.setItem('wb.author', ev.target.value.trim() || 'human');
  });

  return { open, start, close, isOpen, refresh, get id() { return st.id; }, get target() { return st.id ? record()?.data.on ?? null : st.target; } };
}
