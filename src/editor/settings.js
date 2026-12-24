// Settings modal: edit node types, edge types and board settings.
// Every change is a normal undoable edit of the def / board lines.

import { Board } from '../core/doc.js';
import { defMap, BUILTIN_DEFS, SHAPES, PALETTE, EDGE_LINES, EDGE_ARROWS, EDGE_ROUTES, DIRECTIONS } from '../core/schema.js';
import { layout } from '../core/layout.js';
import { renderSVG, shapeSVG, esc } from '../core/render.js';
import { icon } from './icons.js';
import { themed } from './theme.js';
import { say, info, infoOf, ask, dressed } from './host.js';

const NAME_RE = /^[a-z0-9][a-z0-9_-]*$/;

const TERMS = {
  shape: { rect: 'term.shape.rect', rounded: 'term.shape.rounded', pill: 'term.shape.pill', ellipse: 'term.shape.ellipse', circle: 'term.shape.circle', diamond: 'term.shape.diamond', hexagon: 'term.shape.hexagon', cylinder: 'term.shape.cylinder', queue: 'term.shape.queue', document: 'term.shape.document', note: 'term.shape.note', text: 'term.shape.text' },
  color: { gray: 'term.color.gray', blue: 'term.color.blue', green: 'term.color.green', red: 'term.color.red', orange: 'term.color.orange', yellow: 'term.color.yellow', purple: 'term.color.purple', teal: 'term.color.teal', pink: 'term.color.pink', white: 'term.color.white', black: 'term.color.black', none: 'term.color.none' },
  line: { solid: 'term.line.solid', dashed: 'term.line.dashed', dotted: 'term.line.dotted' },
  arrow: { end: 'term.arrow.end', start: 'term.arrow.start', both: 'term.arrow.both', none: 'term.arrow.none' },
  route: { curve: 'term.route.curve', straight: 'term.route.straight', elbow: 'term.route.elbow' },
  direction: { LR: 'term.direction.lr', TB: 'term.direction.tb', RL: 'term.direction.rl', BT: 'term.direction.bt' },
};
const term = (kind, value) => say(TERMS[kind][value]);

export function createSettings({ getBoard, commit, onClose, said }) {
  const root = document.createElement('div');
  root.id = 'settings';
  root.hidden = true;
  document.body.appendChild(root);

  const st = { tab: 'node', sel: { node: null, edge: null } };

  function open(tab = 'node', select) {
    st.tab = tab;
    if (select) st.sel[tab] = select;
    root.hidden = false;
    draw();
  }
  function close() {
    root.hidden = true;
    onClose?.();
  }
  const isOpen = () => !root.hidden;

  /** Redraw unless the user is typing in a field. */
  function refresh() {
    if (!isOpen()) return;
    const a = document.activeElement;
    if (a && root.contains(a) && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') && a.type !== 'checkbox' && a.type !== 'range') return;
    draw();
  }

  // ---- data helpers ------------------------------------------------------

  const board = () => getBoard();
  const defs = (kind) => defMap(board(), kind);
  const usage = (kind, name) => {
    const list = kind === 'edge' ? board().edges : board().nodes;
    const dflt = kind === 'edge' ? 'flow' : 'box';
    return list.filter((r) => (r.data.type || dflt) === name).length;
  };
  const defRecord = (name) => board().find('def', name);

  /** Patch a def, creating an override line for a built-in on first edit. */
  function patchDef(kind, name, patch) {
    commit((b) => {
      let rec = b.find('def', name);
      if (!rec) {
        const base = { ...(BUILTIN_DEFS[name] || { def: name }) };
        if (kind === 'edge') base.kind = 'edge';
        rec = b.add(base);
      }
      b.update(rec, patch);
    });
    draw();
  }

  function addType(kind) {
    const existing = defs(kind);
    let n = 1, name;
    do { name = kind === 'edge' ? `edge-type-${n}` : `type-${n}`; n++; } while (existing[name]);
    commit((b) => b.add(kind === 'edge'
      ? { def: name, kind: 'edge', desc: '' }
      : { def: name, shape: 'rect', desc: '' }));
    st.sel[kind] = name;
    draw();
    root.querySelector('[data-field="name"]')?.select();
  }

  function renameType(kind, oldName, newName) {
    if (newName === oldName) return;
    if (!NAME_RE.test(newName)) { said(say('settings.name.bad')); draw(); return; }
    if (defs(kind)[newName] || defRecord(newName)) {
      said(say('settings.name.taken', { name: newName })); draw(); return;
    }
    commit((b) => {
      let rec = b.find('def', oldName);
      if (!rec) { // renaming a built-in creates a new type from it
        const base = { ...BUILTIN_DEFS[oldName] };
        if (kind === 'edge') base.kind = 'edge';
        rec = b.add(base);
      }
      b.update(rec, { def: newName });
      const list = kind === 'edge' ? b.edges : b.nodes;
      for (const r of list) if (r.data.type === oldName) b.update(r, { type: newName });
    });
    st.sel[kind] = newName;
    draw();
  }

  async function deleteType(kind, name) {
    const isBuiltin = !!BUILTIN_DEFS[name];
    const n = usage(kind, name);
    const dflt = kind === 'edge' ? 'flow' : 'box';
    if (isBuiltin) {
      if (!await ask(say('settings.reset.ask', { name }), say('settings.reset'))) return;
      commit((b) => b.remove(b.find('def', name)));
    } else {
      if (n && !await ask(say(kind === 'edge' ? 'settings.delete.ask_edges' : 'settings.delete.ask_nodes', { count: n, name, becomes: dflt }), say('settings.delete'))) return;
      commit((b) => {
        const list = kind === 'edge' ? b.edges : b.nodes;
        for (const r of list) if (r.data.type === name) b.update(r, { type: null });
        b.remove(b.find('def', name));
      });
      st.sel[kind] = null;
    }
    draw();
  }

  function patchBoard(patch) {
    commit((b) => {
      let rec = b.records.find((r) => r.kind === 'board');
      if (!rec) {
        rec = { kind: 'board', id: '', data: { board: '' }, dirty: true };
        b.records.unshift(rec);
      }
      b.update(rec, patch);
    });
    draw();
  }

  // ---- previews ------------------------------------------------------------

  function preview(kind, name) {
    const b = board();
    const lines = b.defs.map((r) => JSON.stringify(r.data));
    if (kind === 'edge') {
      lines.push('{"node":"a","label":"A","w":90}', '{"node":"b","label":"B","w":90}',
        JSON.stringify({ edge: 'e', from: 'a', to: 'b', type: name, label: say('settings.example.label') }));
      lines.unshift('{"board":"","direction":"LR","legend":false}');
    } else {
      lines.unshift('{"board":"","legend":false}');
      lines.push(JSON.stringify({ node: 'example', type: name, label: say('settings.example'), sub: say('settings.example.sub') }));
    }
    try {
      return renderSVG(layout(Board.parse(lines.join('\n'))), { legend: false, padding: 14, background: 'none' });
    } catch { return ''; }
  }

  function swatchShape(shape) {
    const s = shape === 'circle' ? 18 : null;
    return `<svg width="34" height="24">${shapeSVG(shape === 'text' ? 'rect' : shape, 17, 12, s ?? 28, s ?? 18, '#fff', shape === 'text' ? '#d1d5db' : '#374151', shape === 'text' ? ' stroke-dasharray="2 2"' : '').replace(/stroke-width="1.5"/g, 'stroke-width="1.3"')}</svg>`;
  }

  function colorPicker(field, value, allowDefault = true) {
    let h = `<div class="swatches" data-field="${field}">`;
    if (allowDefault) h += `<button class="sw default ${value == null ? 'on' : ''}" data-value=""${info('settings.swatch.default')}>∅</button>`;
    for (const [name, c] of Object.entries(PALETTE)) {
      const bg = field === 'stroke' ? c.stroke : c.fill;
      h += `<button class="sw ${value === name ? 'on' : ''}" data-value="${name}"${infoOf(term('color', name), say('settings.swatch.info', { color: term('color', name) }))} style="background:${bg === 'none' ? 'repeating-linear-gradient(45deg,#fff,#fff 3px,#e5e7eb 3px,#e5e7eb 6px)' : bg};border-color:${c.stroke === 'none' ? '#d1d5db' : c.stroke}"></button>`;
    }
    const custom = value && value.startsWith('#') ? value : '';
    h += `<input type="color" class="sw-custom" value="${custom || '#888888'}" ${info('settings.swatch.custom')} data-custom="${field}">`;
    return h + '</div>';
  }

  function segmented(field, options, value, does) {
    return `<div class="seg" data-field="${field}">${options.map((o) => `<button data-value="${o}" class="${o === value ? 'on' : ''}"${infoOf(term(field, o), say(does))}>${term(field, o)}</button>`).join('')}</div>`;
  }

  // ---- drawing ---------------------------------------------------------------

  function draw() {
    const tabs = [['node', 'settings.nodes', 'settings.nodes.info'], ['edge', 'settings.edges', 'settings.edges.info'], ['board', 'settings.board', 'settings.board.info']];
    root.innerHTML = themed(`
      <div class="modal-backdrop" data-close></div>
      <div class="modal" role="dialog" aria-label="${say('settings.title')}">
        <header>
          <nav>${tabs.map(([k, l, does]) => `<button data-tab="${k}" class="${st.tab === k ? 'on' : ''}"${infoOf(say(l), say(does))}>${say(l)}</button>`).join('')}</nav>
          <button class="icon-btn" data-close${info('settings.close')}>${icon('x')}</button>
        </header>
        <div class="modal-body">${st.tab === 'board' ? boardTab() : typesTab(st.tab)}</div>
      </div>`);
  }

  function typesTab(kind) {
    const all = defs(kind);
    const names = Object.keys(all).sort((a, b) => (all[a].builtin ? 1 : 0) - (all[b].builtin ? 1 : 0));
    if (!st.sel[kind] || !all[st.sel[kind]]) st.sel[kind] = names[0];
    const sel = st.sel[kind];
    const list = names.map((n) => {
      const d = all[n];
      const builtin = !!BUILTIN_DEFS[n];
      const overridden = builtin && !!defRecord(n);
      return `<button class="type-row ${n === sel ? 'on' : ''}" data-select="${esc(n)}"${infoOf(n, say('settings.type.info'))}>
        <span class="mini">${kind === 'edge' ? edgeMini(d) : swatchShape(SHAPES[d.shape] ? d.shape : 'rounded')}</span>
        <span class="tname">${esc(n)}${builtin ? `<em>${say(overridden ? 'settings.builtin_edited' : 'settings.builtin')}</em>` : ''}</span>
        <span class="count">${usage(kind, n) || ''}</span>
      </button>`;
    }).join('');
    return `
      <div class="types">
        <div class="type-list">
          ${list}
          <button class="add-type" data-add="${kind}"${info(kind === 'edge' ? 'types.new_edge' : 'types.new_node')}>${icon('plus', 14)} ${say(kind === 'edge' ? 'types.new_edge' : 'types.new_node')}</button>
        </div>
        <div class="type-form">${sel ? (kind === 'edge' ? edgeForm(sel, all[sel]) : nodeForm(sel, all[sel])) : ''}</div>
      </div>`;
  }

  function edgeMini(d) {
    const stroke = d.color ? (PALETTE[d.color]?.stroke ?? d.color) : '#374151';
    const dash = d.line === 'dashed' ? ' stroke-dasharray="4 3"' : d.line === 'dotted' ? ' stroke-dasharray="1 3"' : '';
    return `<svg width="34" height="24"><path d="M3,12 H27" stroke="${stroke}" stroke-width="1.6"${dash}/>${(d.arrow ?? 'end') === 'none' ? '' : `<polygon points="31,12 25,9 25,15" fill="${stroke}"/>`}</svg>`;
  }

  function common(name, d, kind) {
    const builtin = !!BUILTIN_DEFS[name];
    const overridden = builtin && !!defRecord(name);
    return `
      <div class="preview">${preview(kind, name)}</div>
      <label>${say('settings.name')}<input data-field="name" value="${esc(name)}" spellcheck="false"${info('settings.name')}></label>
      <label>${say('settings.meaning')} <small>${say('settings.meaning.note')}</small>
        <input data-field="desc" value="${esc(d.desc || '')}" placeholder="${say('settings.meaning.example')}"${info('settings.meaning')}></label>
      ${builtin && !overridden ? '' : `<div class="danger"><button data-delete${dressed('outline')}${info(builtin ? 'settings.reset' : 'settings.delete')}>${icon('trash', 14)} ${say(builtin ? 'settings.reset' : 'settings.delete')}</button></div>`}`;
  }

  function nodeForm(name, d) {
    const shape = SHAPES[d.shape] ? d.shape : 'rounded';
    const sh = SHAPES[shape];
    return `
      <div data-kind="node" data-name="${esc(name)}">
      ${common(name, d, 'node').replace('<div class="danger">', `
        <div class="field">${say('settings.shape')}<div class="shapes" data-field="shape">${Object.keys(SHAPES).map((s) => `<button data-value="${s}" class="${s === shape ? 'on' : ''}"${infoOf(term('shape', s), say('settings.shape.info'))}>${swatchShape(s)}<span>${term('shape', s)}</span></button>`).join('')}</div></div>
        <div class="field">${say('settings.color')} <small>${say('settings.color.note')}</small>${colorPicker('color', d.color)}</div>
        <div class="field">${say('settings.fill')}${colorPicker('fill', d.fill)}</div>
        <div class="field">${say('settings.border')}${colorPicker('stroke', d.stroke)}</div>
        <div class="row3">
          <label>${say('settings.width')}<input type="number"${info('settings.width')} data-field="w" value="${d.w ?? ''}" placeholder="${sh.w}" min="20" step="10"></label>
          <label>${say('settings.height')}<input type="number"${info('settings.height')} data-field="h" value="${d.h ?? ''}" placeholder="${sh.h}" min="16" step="4"></label>
          <label>${say('settings.max_width')}<input type="number"${info('settings.max_width')} data-field="maxw" value="${d.maxw ?? ''}" placeholder="260" min="40" step="10"></label>
        </div>
        <div class="checks">
          <label><input type="checkbox"${info('settings.dashed')} data-field="dash" ${d.dash ? 'checked' : ''}> ${say('settings.dashed')}</label>
          <label><input type="checkbox"${info('settings.bold')} data-field="bold" ${d.bold ? 'checked' : ''}> ${say('settings.bold')}</label>
        </div>
        <div class="danger">`)}
      </div>`;
  }

  function edgeForm(name, d) {
    return `
      <div data-kind="edge" data-name="${esc(name)}">
      ${common(name, d, 'edge').replace('<div class="danger">', `
        <div class="field">${say('settings.line')}${segmented('line', EDGE_LINES, d.line ?? 'solid', 'settings.line.info')}</div>
        <div class="field">${say('settings.arrow')}${segmented('arrow', EDGE_ARROWS, d.arrow ?? 'end', 'settings.arrow.info')}</div>
        <div class="field">${say('settings.route')}${segmented('route', EDGE_ROUTES, d.route ?? '', 'settings.route.info')}</div>
        <div class="field">${say('settings.color')}${colorPicker('color', d.color)}</div>
        <div class="row3"><label>${say('settings.line_width')}<input type="number"${info('settings.line_width')} data-field="width" value="${d.width ?? ''}" placeholder="1.5" min="0.5" max="8" step="0.5"></label></div>
        <div class="danger">`)}
      </div>`;
  }

  function boardTab() {
    const s = board().settings;
    return `
      <div class="board-form" data-kind="board">
        <div class="field">${say('settings.direction')} <small>${say('settings.direction.note')}</small>${segmented('direction', DIRECTIONS, s.direction || 'LR', 'settings.direction.info')}</div>
        <label>${say('settings.spacing')} <small>${(s.gap ?? 1).toFixed(2)}×</small><input type="range"${info('settings.spacing')} data-field="gap" min="0.5" max="2.5" step="0.05" value="${s.gap ?? 1}"></label>
        <div class="checks"><label><input type="checkbox"${info('settings.legend')} data-field="legend" ${s.legend === false ? '' : 'checked'}> ${say('settings.legend')}</label></div>
      </div>`;
  }

  // ---- events ----------------------------------------------------------------

  const scope = (el) => el.closest('[data-kind]');

  function setField(el, field, value) {
    const sc = scope(el);
    if (!sc) return;
    const kind = sc.dataset.kind;
    if (kind === 'board') {
      if (field === 'legend') value = value ? null : false;
      if (field === 'gap' && value === 1) value = null;
      return patchBoard({ [field]: value === '' ? null : value });
    }
    const name = sc.dataset.name;
    if (field === 'name') return renameType(kind, name, String(value).trim());
    if (field === 'dash' || field === 'bold') value = value ? true : null;
    if (field === 'color') {
      // A color choice resets the individual fill/border overrides.
      return patchDef(kind, name, { color: value || null, ...(kind === 'node' ? { fill: null, stroke: null } : {}) });
    }
    patchDef(kind, name, { [field]: value === '' || value == null ? null : value });
  }

  root.addEventListener('click', (ev) => {
    const t = ev.target;
    if (t.closest('[data-close]')) return close();
    const tab = t.closest('[data-tab]');
    if (tab) { st.tab = tab.dataset.tab; return draw(); }
    const sel = t.closest('[data-select]');
    if (sel) { st.sel[st.tab] = sel.dataset.select; return draw(); }
    const add = t.closest('[data-add]');
    if (add) return addType(add.dataset.add);
    if (t.closest('[data-delete]')) {
      const sc = scope(t);
      return deleteType(sc.dataset.kind, sc.dataset.name);
    }
    const opt = t.closest('[data-value]');
    if (opt) {
      const group = opt.parentElement.closest('[data-field]');
      if (!group) return;
      let v = opt.dataset.value;
      const f = group.dataset.field;
      // Clicking the active option of an optional field clears it back to default.
      if (opt.classList.contains('on') && (f === 'route' && scope(opt).dataset.kind !== 'board')) v = '';
      setField(opt, f, v || null);
    }
  });

  root.addEventListener('change', (ev) => {
    const t = ev.target;
    if (t.dataset.custom) return setField(t, t.dataset.custom, t.value);
    const f = t.dataset.field;
    if (!f) return;
    let v = t.type === 'checkbox' ? t.checked : t.value;
    if (t.type === 'number' || t.type === 'range') v = t.value === '' ? null : Number(t.value);
    setField(t, f, v);
  });

  root.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.key === 'Escape') { if (document.activeElement?.tagName === 'INPUT') document.activeElement.blur(); else close(); }
    if (ev.key === 'Enter' && ev.target.tagName === 'INPUT') ev.target.blur();
  });

  return { open, close, isOpen, refresh, addType };
}
