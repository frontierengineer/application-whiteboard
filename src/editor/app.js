// Live editor. The whiteboard file is the source of truth: every edit
// is written straight back, and edits made by anyone else (an agent, a text
// editor) stream in and re-render.

import { Board, slug } from '../core/doc.js';
import { validate, defMap, SHAPES, color, INK } from '../core/schema.js';
import { layout } from '../core/layout.js';
import { renderContent, renderSVG, shapeSVG, esc } from '../core/render.js';
import { icon } from './icons.js';
import { createSettings } from './settings.js';
import { createDocs } from './docs.js';
import { createThread } from './thread.js';
import { makeResizable } from './resize.js';
import { installAvoid, setAvoidDraft } from '../core/avoid.js';
import { setChartEngine, prepareCharts } from '../core/figures.js';
import { themed } from './theme.js';
import { storage, openDocument, saveDocument, exportAs, chartEngine, lineRouter, say, info, infoOf, dressed } from './host.js';

// Charts render with Vega-Lite, loaded the first time a board has one.
let vegaEngine = null;
setChartEngine(async (spec, w, h) => {
  vegaEngine ??= chartEngine();
  return (await vegaEngine)(spec, w, h);
});

// Lines route with libavoid (WebAssembly) once it has loaded; until then, and
// if it cannot load, the built-in router draws them.
lineRouter()
  .then((avoid) => {
    installAvoid(avoid);
    if (state.board) render();
  })
  .catch((err) => console.warn('libavoid unavailable, using the built-in router:', err));

const $ = (s) => document.querySelector(s);
const svg = $('#canvas');
const world = $('#world');
const editor = $('#editor');
const panel = $('#panel');

const state = {
  board: new Board(),
  version: null,
  lay: null,
  bounds: null,
  selected: null,          // primary selection: id of node / edge / group
  extra: new Set(),        // further selected node ids (multi-select)
  space: false,            // space held: drag pans
  lastDown: null,          // for double-click detection
  activeType: null,        // node type for new nodes
  activeEdgeType: null,    // edge type for new edges
  view: { x: 40, y: 40, k: 1 },
  undo: [],
  redo: [],
  fresh: new Set(),        // nodes created here whose id should follow their first label
  gesture: null,           // current pointer gesture
  pendingRemote: null,     // remote update deferred until a gesture ends
  unsaved: false,          // the last save did not reach the file
  saves: 0,                // saves on their way to the file
  fitted: false,
  file: 'board',
  minimap: storage.getItem('wb.minimap') === '1',
};

// Icons for the bottom bar.
for (const [id, name] of [['zoom-out', 'minus'], ['zoom-in', 'plus'], ['minimap-toggle', 'map'], ['legend-toggle', 'legend'],
  ['fit', 'fit'], ['pinall', 'pin'], ['unpinall', 'unpin'], ['undo', 'undo'], ['redo', 'redo'],
  ['toggle-panel', 'panel'], ['settings-btn', 'gear'], ['types-toggle', 'sidebar']]) {
  $('#' + id).innerHTML = icon(name);
}
if (storage.getItem('wb.inspector') === '1') panel.classList.remove('hidden');
if (storage.getItem('wb.types') === '0') $('main').classList.add('no-types');

// The right-side panel (docs or discussion) has an "open" intent that outlives
// the selection: while open it shows whatever the selected node or edge has,
// and hides (without closing) when there is nothing to show. Closing it (×,
// Escape) clears the intent, so selecting things no longer brings it back.
let syncingSide = false;
const quietly = (fn) => { syncingSide = true; try { fn(); } finally { syncingSide = false; } };
const setSide = (v) => { state.side = v; if (v) storage.setItem('wb.side', v); else storage.removeItem('wb.side'); };
state.side = ['docs', 'thread'].includes(storage.getItem('wb.side')) ? storage.getItem('wb.side') : null;

const docs = createDocs({
  getBoard: () => state.board,
  commit: (fn) => commit(fn),
  onClose: () => { if (!syncingSide) setSide(null); },
});

const thread = createThread({
  getBoard: () => state.board,
  commit: (fn) => commit(fn),
  onClose: () => { if (!syncingSide) setSide(null); },
});

const onPanelResize = () => { if (!editor.hidden) positionEditor(); positionSelbar(); updateMinimapView(); };
makeResizable(panel, 'inspector', { min: 240, onResize: onPanelResize });
makeResizable($('#docs'), 'docs', { min: 300, onResize: onPanelResize });
makeResizable($('#thread'), 'thread', { min: 280, onResize: onPanelResize });

const settings = createSettings({
  getBoard: () => state.board,
  commit: (fn) => commit(fn),
  said: (message) => flash(message),
});

// ---------------------------------------------------------------------------
// Sync with the file, through whatever holds it (see host.js)

function load() {
  return openDocument({
    doc({ text, version, file, fresh }) {
      $('#empty').hidden = true;
      if (fresh) {
        state.file = file;
        state.board = new Board();
        state.undo = []; state.redo = [];
        state.fitted = false;
        state.pendingRemote = null;
        state.unsaved = false;
        select(null);
        applyRemote(text, version);
        return;
      }
      // Work on its way to the file settles this itself: it is saved over the
      // version it was made on, and where that has changed the person is asked.
      if (state.unsaved) { save(); return; }
      if (state.saves > 0) return;
      if (state.gesture || !editor.hidden) { state.pendingRemote = { text, version }; return; }
      applyRemote(text, version);
    },
    none(create, heading, act, does) { showEmpty(heading, act, create, does); },
    problem(message) { showEmpty(message); },
    again() { if (state.unsaved) save(); },
    said: flash,
  });
}

// In place of a board: why there is none, and the act that opens one.
function showEmpty(heading, act, run, does) {
  $('#empty-icon').innerHTML = icon('legend');
  $('#empty-heading').textContent = heading;
  const button = $('#empty-act');
  button.hidden = !act;
  button.textContent = act || '';
  if (act) { button.setAttribute('data-variant', 'primary'); button.setAttribute('data-info-title', act); button.setAttribute('data-info', does); }
  button.onclick = run ? () => { run(); } : null;
  $('#empty').hidden = false;
}

function applyRemote(text, version) {
  state.version = version;
  if (text === state.board.serialize()) { if (!state.fitted) { render(); fit(); state.fitted = true; } return; }
  const hadBoard = state.board.records.length > 0;
  state.board = Board.parse(text);
  if (state.selected && !state.board.get(state.selected)) select(null);
  if (hadBoard) flash(say('said.updated'));
  render();
  if (!state.fitted) { fit(); state.fitted = true; }
}

let saving = Promise.resolve();
function save() {
  const text = state.board.serialize();
  state.unsaved = false;
  state.pendingRemote = null;
  state.saves++;
  saving = saving.then(async () => {
    try {
      const answered = await saveDocument(text, state.version);
      if (answered.failed) { state.unsaved = true; flash(answered.failed); return; }
      state.version = answered.version;
      state.unsaved = false;
      if (answered.saved) return;
      flash(say('said.conflict'));
      state.board = Board.parse(answered.text);
      if (state.selected && !state.board.get(state.selected)) select(null);
      render();
    } catch {
      state.unsaved = true;
      flash(say('said.save_failed'));
    } finally {
      state.saves--;
    }
  });
}

/** The board settings line, created on first use. */
function boardRecord(b) {
  let rec = b.records.find((r) => r.kind === 'board');
  if (!rec) {
    rec = { kind: 'board', id: '', data: { board: '' }, dirty: true };
    b.records.unshift(rec);
  }
  return rec;
}

// ---------------------------------------------------------------------------
// Editing primitives

/** Run a mutation as one undoable step, then save + render. */
function commit(fn, { snapshot } = {}) {
  const before = snapshot ?? state.board.serialize();
  fn(state.board);
  const after = state.board.serialize();
  if (after === before) { render(); return; }
  state.undo.push(before);
  if (state.undo.length > 200) state.undo.shift();
  state.redo = [];
  save();
  render();
}

function undo() {
  if (!state.undo.length) return;
  state.redo.push(state.board.serialize());
  state.board = Board.parse(state.undo.pop());
  if (state.selected && !state.board.get(state.selected)) select(null);
  save(); render();
}
function redo() {
  if (!state.redo.length) return;
  state.undo.push(state.board.serialize());
  state.board = Board.parse(state.redo.pop());
  save(); render();
}

function select(id) {
  state.selected = id;
  state.extra.clear();
}

/** All selected node ids (primary first). */
function selectedNodeIds() {
  const ids = [];
  if (state.selected && state.board.find('node', state.selected)) ids.push(state.selected);
  for (const id of state.extra) if (id !== state.selected && state.board.find('node', id)) ids.push(id);
  return ids;
}

function toggleSelect(id) {
  const ids = selectedNodeIds();
  if (ids.includes(id)) {
    const rest = ids.filter((x) => x !== id);
    state.selected = rest[0] ?? null;
    state.extra = new Set(rest.slice(1));
  } else if (!ids.length) {
    select(id);
  } else {
    if (!state.board.find('node', state.selected)) { select(id); return; }
    state.extra.add(id);
  }
}

function selectedRecord() {
  return state.selected ? state.board.get(state.selected) : null;
}

function addNode({ x, y, from } = {}) {
  const type = state.activeType || 'box';
  const id = state.board.uniqueId(type === 'box' ? 'node' : type);
  const data = { node: id };
  if (type !== 'box') data.type = type;
  data.label = type === 'box' ? say('board.new_node') : say('board.new_typed', { type });
  const fromRec = from ? state.board.find('node', from) : null;
  if (fromRec?.data.in) data.in = fromRec.data.in;
  if (x != null) { data.x = Math.round(x); data.y = Math.round(y); }
  commit((b) => {
    b.add(data);
    if (from) addEdgeData(b, from, id);
  });
  state.fresh.add(id);
  select(id);
  render();
  startLabelEdit(id, { selectAll: true });
}

function addEdgeData(b, from, to) {
  const data = { edge: b.uniqueId(`${from}-${to}`), from, to };
  if (state.activeEdgeType && state.activeEdgeType !== 'flow') data.type = state.activeEdgeType;
  b.add(data);
  return data.edge;
}

function removeSelected() {
  const ids = selectedNodeIds();
  if (ids.length > 1) {
    commit((b) => { for (const id of ids) { const r = b.find('node', id); if (r) b.remove(r); } pruneEmptyGroups(b); });
    select(null);
    render();
    return;
  }
  const rec = selectedRecord();
  if (!rec) return;
  commit((b) => { b.remove(rec); if (rec.kind === 'node') pruneEmptyGroups(b); });
  select(null);
  render();
}

function togglePin() {
  const rec = selectedRecord();
  if (!rec || rec.kind !== 'node') return;
  const n = state.lay.nodes.find((x) => x.id === rec.id);
  commit((b) => {
    if ('x' in rec.data) b.update(rec, { x: null, y: null });
    else b.update(rec, { x: Math.round(n.cx), y: Math.round(n.cy) });
  });
}

/** Remove groups left with no nodes and no child groups. */
function pruneEmptyGroups(b) {
  for (let changed = true; changed;) {
    changed = false;
    for (const g of b.groups) {
      const used = b.nodes.some((r) => r.data.in === g.id) || b.groups.some((r) => r.data.in === g.id);
      if (!used) { b.remove(g); changed = true; }
    }
  }
}

function groupSelection() {
  const ids = selectedNodeIds();
  if (ids.length < 2) { flash(say('said.group_few')); return; }
  const parents = new Set(ids.map((id) => state.board.find('node', id).data.in || ''));
  const parent = parents.size === 1 ? [...parents][0] : '';
  let gid;
  commit((b) => {
    gid = b.uniqueId('group');
    const data = { group: gid, label: say('board.new_group') };
    if (parent) data.in = parent;
    b.add(data);
    for (const id of ids) b.update(b.find('node', id), { in: gid });
    pruneEmptyGroups(b);
  });
  state.fresh.add(gid);
  select(gid);
  render();
  startLabelEdit(gid, { selectAll: true });
}

function ungroup() {
  const rec = selectedRecord();
  if (rec?.kind !== 'group') return;
  const members = state.board.nodes.filter((r) => r.data.in === rec.id).map((r) => r.id);
  commit((b) => b.remove(rec));
  state.selected = members[0] ?? null;
  state.extra = new Set(members.slice(1));
  render();
}

function leaveGroup() {
  const ids = selectedNodeIds();
  commit((b) => {
    for (const id of ids) {
      const r = b.find('node', id);
      const parent = r.data.in ? b.find('group', r.data.in)?.data.in : null;
      b.update(r, { in: parent || null });
    }
    pruneEmptyGroups(b);
  });
}

/**
 * After dragging nodes, put them in the group they were dropped into.
 * Dragging never takes a node out of a group: that is the "Remove from
 * group" button, so a group box simply grows to follow its members.
 */
function regroupAfterDrag(ids) {
  // Group boxes as they would be without the moved nodes.
  const tmp = state.board.clone();
  for (const id of ids) tmp.update(tmp.find('node', id), { in: null });
  const boxes = layout(tmp).groups;
  const ancestors = (gid) => {
    const out = new Set();
    let g = gid;
    while (g && !out.has(g)) { out.add(g); g = state.board.find('group', g)?.data.in; }
    return out;
  };
  const changes = [];
  for (const id of ids) {
    const rec = state.board.find('node', id);
    const cur = rec.data.in || null;
    const n = state.lay.nodes.find((x) => x.id === id);
    if (!n) continue;
    const inside = boxes.filter((g) => n.cx > g.x && n.cx < g.x + g.w && n.cy > g.y && n.cy < g.y + g.h);
    inside.sort((a, b) => b.depth - a.depth);
    const target = inside[0]?.id;
    // Only move *into* a group: not the current one, and not one of its ancestors (that would be leaving).
    if (!target || target === cur || (cur && ancestors(cur).has(target))) continue;
    changes.push([rec, target]);
  }
  for (const [rec, target] of changes) state.board.update(rec, { in: target });
  if (changes.length) pruneEmptyGroups(state.board);
  return changes.length;
}

function setType(name, kind) {
  if (kind === 'edge') state.activeEdgeType = name;
  else state.activeType = name;
  const rec = selectedRecord();
  const isDefault = kind === 'edge' ? name === 'flow' : name === 'box';
  const many = kind === 'node' ? selectedNodeIds() : [];
  if (many.length > 1) {
    commit((b) => { for (const id of many) b.update(b.find('node', id), { type: isDefault ? null : name }); });
  } else if (rec && rec.kind === kind) {
    commit((b) => b.update(rec, { type: isDefault ? null : name }));
  } else {
    render();
  }
}

// ---------------------------------------------------------------------------
// Rendering

function render() {
  const board = state.board;
  // Quicker, rougher routing while something is being dragged.
  setAvoidDraft(Boolean(state.gesture?.moved));
  const lay = (state.lay = layout(board));
  // Charts render in the background; draw again once new ones are ready.
  if (lay.nodes.some((n) => n.figure?.kind === 'chart')) prepareCharts(lay).then((fresh) => { if (fresh) render(); });
  const nodeDefs = defMap(board, 'node');
  const edgeDefs = defMap(board, 'edge');
  if (!state.activeType || !nodeDefs[state.activeType]) state.activeType = firstUserDef(nodeDefs) || 'box';
  if (!state.activeEdgeType || !edgeDefs[state.activeEdgeType]) state.activeEdgeType = 'flow';

  const { content, bounds } = renderContent(lay, { interactive: true, discussions: true, now: Date.now() / 1000 });
  state.bounds = bounds;
  world.innerHTML = themed(content) + overlay(lay);
  applyView();
  renderTypes(nodeDefs, edgeDefs);
  renderPanel();
  renderIssues();
  renderMinimap(content);
  renderSelbar();
  $('#undo').disabled = !state.undo.length;
  $('#redo').disabled = !state.redo.length;
  $('#legend-toggle').classList.toggle('on', board.settings.legend !== false);
  $('#minimap-toggle').classList.toggle('on', state.minimap);
  $('#toggle-panel').classList.toggle('on', !panel.classList.contains('hidden'));
  $('#types-toggle').classList.toggle('on', !$('main').classList.contains('no-types'));
  settings.refresh();
  syncSide();
}

/** Show or hide the docs/discussion panel to match the selection (see setSide). */
function syncSide() {
  quietly(() => { docs.refresh(); thread.refresh(); });
  if (!state.side) return;
  const sel = selectedNodeIds().length <= 1 ? selectedRecord() : null;
  const target = sel && (sel.kind === 'node' || sel.kind === 'edge') ? sel : null;
  const id = target?.id;
  // Docs: the target has some, or the panel is already writing them (Add docs).
  const canDocs = !!id && (!!target.data.doc || (docs.isOpen() && docs.id === id));
  // Discussion: keep the one showing if it is on the target, else the target's first.
  const keepThread = !!id && thread.isOpen() && thread.target === id;
  const disc = keepThread ? thread.id : id ? state.board.discussions.find((d) => d.data.on === id)?.id : null;
  const canThread = keepThread || !!disc;
  const show = state.side === 'docs'
    ? (canDocs ? 'docs' : canThread ? 'thread' : null)
    : (canThread ? 'thread' : canDocs ? 'docs' : null);
  quietly(() => {
    if (show !== 'docs' && docs.isOpen()) docs.close();
    if (show !== 'thread' && thread.isOpen()) thread.close();
    if (show === 'docs' && !(docs.isOpen() && docs.id === id)) docs.open(id, { focus: false });
    if (show === 'thread' && !keepThread) thread.open(disc);
  });
}

// Keep "5m ago" labels on discussion cards fresh.
setInterval(() => { if (state.board.discussions.length && !state.gesture && editor.hidden) render(); }, 60000);

function firstUserDef(defs) {
  return Object.entries(defs).find(([, d]) => !d.builtin)?.[0];
}

function overlay(lay) {
  const id = state.selected;
  if (!id) return '';
  const ids = selectedNodeIds();
  if (ids.length > 1) {
    return ids.map((nid) => {
      const m = lay.nodes.find((x) => x.id === nid);
      return m ? `<rect class="sel-box" x="${m.cx - m.w / 2 - 5}" y="${m.cy - m.h / 2 - 5}" width="${m.w + 10}" height="${m.h + 10}" rx="6"/>` : '';
    }).join('');
  }
  const n = lay.nodes.find((x) => x.id === id);
  if (n) {
    const p = 5;
    const horizontal = lay.direction === 'LR' || lay.direction === 'RL';
    const hx = horizontal ? n.cx + (lay.direction === 'RL' ? -1 : 1) * (n.w / 2 + 14) : n.cx;
    const hy = horizontal ? n.cy : n.cy + (lay.direction === 'BT' ? -1 : 1) * (n.h / 2 + 14);
    return `<rect class="sel-box" x="${n.cx - n.w / 2 - p}" y="${n.cy - n.h / 2 - p}" width="${n.w + 2 * p}" height="${n.h + 2 * p}" rx="6"/>`
      + `<circle class="wb-handle" data-handle="${esc(n.id)}" cx="${hx}" cy="${hy}" r="6"${info('canvas.connect')}></circle>`;
  }
  const e = lay.edges.find((x) => x.id === id);
  if (e) {
    // Ends slide along their box's outline; bend points move; drag the line to add one.
    const eid = esc(e.id);
    let h = `<path class="sel-edge" d="${e.d}"/>`;
    (e.via || []).forEach((p, i) => {
      h += `<rect class="wb-via" data-via="${eid}#${i}" x="${p[0] - 5}" y="${p[1] - 5}" width="10" height="10" rx="2"${info('canvas.bend')}></rect>`;
    });
    if (e.from !== e.to) {
      h += `<circle class="wb-end" data-end="${eid}#from" cx="${e.start[0]}" cy="${e.start[1]}" r="5.5"${info('canvas.leaves')}></circle>`;
      h += `<circle class="wb-end" data-end="${eid}#to" cx="${e.end[0]}" cy="${e.end[1]}" r="5.5"${info('canvas.arrives')}></circle>`;
    }
    return h;
  }
  const g = lay.groups.find((x) => x.id === id);
  if (g) return `<rect class="sel-box" x="${g.x - 4}" y="${g.y - 4}" width="${g.w + 8}" height="${g.h + 8}" rx="14"/>`;
  return '';
}

const ROUTE_KEYS = ['fromSide', 'toSide', 'fromPos', 'toPos', 'via'];

function groupBox(id) {
  const g = state.lay.groups.find((x) => x.id === id);
  return g && { cx: g.x + g.w / 2, cy: g.y + g.h / 2, w: g.w, h: g.h };
}

/** The side of a box nearest a point, and the point's place along it (0–1, snapped). */
function nearestSide(box, x, y) {
  const l = box.cx - box.w / 2, r = box.cx + box.w / 2, t = box.cy - box.h / 2, b = box.cy + box.h / 2;
  const cands = [
    { side: 'left', d: Math.abs(x - l), pos: (y - t) / box.h },
    { side: 'right', d: Math.abs(x - r), pos: (y - t) / box.h },
    { side: 'top', d: Math.abs(y - t), pos: (x - l) / box.w },
    { side: 'bottom', d: Math.abs(y - b), pos: (x - l) / box.w },
  ];
  const best = cands.sort((p, q) => p.d - q.d)[0];
  let pos = Math.min(1, Math.max(0, best.pos));
  pos = Math.abs(pos - 0.5) < 0.06 ? 0.5 : Math.round(pos * 20) / 20;
  return { side: best.side, pos };
}

/** Where a new bend point at p goes in an edge's list: the segment of [start, ...via, end] nearest p. */
function bendIndex(e, p) {
  const pts = [e.start, ...(e.via || []), e.end];
  let best = 0, bestD = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = segDist(p, pts[i], pts[i + 1]);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy || 1;
  const u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy);
}

function swatch(def, kind) {
  if (kind === 'edge') {
    const stroke = color(def.color, 'stroke') ?? INK;
    const dash = def.line === 'dashed' ? ' stroke-dasharray="4 3"' : def.line === 'dotted' ? ' stroke-dasharray="1 3"' : '';
    return `<svg width="26" height="16"><path d="M2,8 H22" stroke="${stroke}" stroke-width="1.5"${dash}/><polygon points="24,8 18,5 18,11" fill="${stroke}"/></svg>`;
  }
  const shape = SHAPES[def.shape] ? def.shape : 'rounded';
  const fill = color(def.fill ?? def.color, 'fill') ?? (shape === 'text' ? 'none' : '#fff');
  const stroke = color(def.stroke ?? def.color, 'stroke') ?? (shape === 'text' ? '#d1d5db' : INK);
  const s = shape === 'circle' ? 16 : null;
  const inner = shapeSVG(shape, 13, 9, s ?? 22, s ?? 14, fill, stroke, def.dash ? ' stroke-dasharray="3 2"' : '')
    .replace(/stroke-width="1.5"/g, 'stroke-width="1.2"');
  return `<svg width="26" height="18">${inner}</svg>`;
}

function renderTypes(nodeDefs, edgeDefs) {
  const byBuiltin = ([, a], [, b]) => (a.builtin ? 1 : 0) - (b.builtin ? 1 : 0);
  const nodeEntries = Object.entries(nodeDefs).sort(byBuiltin);
  const edgeEntries = Object.entries(edgeDefs).sort(byBuiltin);
  let html = `<h5>${say('types.nodes')}<button data-add="node"${info('types.new_node')}>${icon('plus', 14)}</button></h5>`;
  nodeEntries.forEach(([name, d], i) => {
    html += `<button class="t ${state.activeType === name ? 'active' : ''}" data-type="${esc(name)}" data-kind="node"${infoOf(name, say('types.node.info'))}>${swatch(d, 'node')}<span class="n">${esc(name)}</span>${i < 9 ? `<kbd>${i + 1}</kbd>` : ''}</button>`;
  });
  html += `<h5>${say('types.edges')}<button data-add="edge"${info('types.new_edge')}>${icon('plus', 14)}</button></h5>`;
  edgeEntries.forEach(([name, d], i) => {
    html += `<button class="t ${state.activeEdgeType === name ? 'active' : ''}" data-type="${esc(name)}" data-kind="edge"${infoOf(name, say('types.edge.info'))}>${swatch(d, 'edge')}<span class="n">${esc(name)}</span>${i < 9 ? `<kbd>⇧${i + 1}</kbd>` : ''}</button>`;
  });
  html += `<button class="edit-types" data-edit${info('types.edit')}>${icon('gear', 14)} ${say('types.edit')}</button>`;
  $('#types').innerHTML = themed(html);
  state.paletteOrder = nodeEntries.map(([n]) => n);
  state.edgeOrder = edgeEntries.map(([n]) => n);
}

$('#types').addEventListener('click', (ev) => {
  const add = ev.target.closest('[data-add]');
  if (add) { settings.open(add.dataset.add); settings.addType?.(add.dataset.add); return; }
  if (ev.target.closest('[data-edit]')) { settings.open('node', state.activeType); return; }
  const b = ev.target.closest('button[data-type]');
  if (b) setType(b.dataset.type, b.dataset.kind);
});
$('#types').addEventListener('dblclick', (ev) => {
  const b = ev.target.closest('button[data-type]');
  if (b) settings.open(b.dataset.kind, b.dataset.type);
});

function renderPanel() {
  if (panel.classList.contains('hidden')) return;
  const rec = selectedRecord();
  if (document.activeElement && panel.contains(document.activeElement) && document.activeElement.tagName === 'TEXTAREA') return;
  if (!rec) {
    const s = state.board.settings;
    panel.innerHTML = `
      <h3>${esc(s.board || say('inspector.board'))}</h3>
      ${s.desc ? `<div class="desc">${esc(s.desc)}</div>` : ''}
      <div class="desc">${say('inspector.counts', { nodes: state.board.nodes.length, edges: state.board.edges.length, groups: state.board.groups.length })}</div>
      <h4>${say('inspector.issues')}</h4>
      ${issuesHTML(validate(state.board)) || `<div class="desc">${say('inspector.issues.none')}</div>`}
      <h4>${say('inspector.keys')}</h4>
      <div class="keys">
        <kbd>${say('keys.by.double_click')}</kbd><span>${say('keys.add')}</span>
        <kbd>${say('keys.by.drag')}</kbd><span>${say('keys.move')}</span>
        <kbd>${say('keys.by.drag_empty')}</kbd><span>${say('keys.select')}</span>
        <kbd>Ctrl+G</kbd><span>${say('keys.group')}</span>
        <kbd>${say('keys.by.shift_drag')}</kbd><span>${say('keys.connect')}</span>
        <kbd>Tab</kbd><span>${say('keys.add_connected')}</span>
        <kbd>Enter</kbd><span>${say('keys.label')}</span>
        <kbd>P</kbd><span>${say('keys.pin')}</span>
        <kbd>1–9</kbd><span>${say('keys.type')}</span>
        <kbd>D</kbd><span>${say('keys.docs')}</span>
        <kbd>C</kbd><span>${say('keys.discuss')}</span>
        <kbd>Del</kbd><span>${say('keys.delete')}</span>
        <kbd>F</kbd><span>${say('keys.fit')}</span>
        <kbd>Ctrl+wheel</kbd><span>${say('keys.zoom')}</span>
        <kbd>Ctrl+Z</kbd><span>${say('keys.undo')}</span>
      </div>`;
    return;
  }
  const kindDefs = defMap(state.board, rec.kind === 'edge' ? 'edge' : 'node');
  const typeName = rec.data.type || (rec.kind === 'edge' ? 'flow' : rec.kind === 'node' ? 'box' : null);
  const typeDesc = typeName ? kindDefs[typeName]?.desc : null;
  const own = validate(state.board).filter((i) => i.id === rec.id);
  const pinned = rec.kind === 'node' && 'x' in rec.data;
  panel.innerHTML = `
    <h3><span class="kind">${rec.kind}</span>${esc(rec.id)}</h3>
    ${typeName ? `<div class="desc"><b>${esc(typeName)}</b>${typeDesc ? ` — ${esc(typeDesc)}` : ''}</div>` : ''}
    ${rec.data.desc ? `<div class="desc">${esc(rec.data.desc)}</div>` : ''}
    ${rec.kind === 'node' || rec.kind === 'edge' ? `<div class="row"><button id="docs-btn"${dressed('outline')}${info(rec.data.doc ? 'inspector.docs' : 'inspector.docs_add')}>${say(rec.data.doc ? 'inspector.docs' : 'inspector.docs_add')}</button></div>` : ''}
    ${rec.kind === 'node' ? `<div class="row"><button id="pin-btn"${dressed('outline')}${info(pinned ? 'inspector.unpin' : 'inspector.pin')}>${say(pinned ? 'inspector.unpin' : 'inspector.pin')}</button></div>
    <h4>${say('inspector.group')}</h4>
    <select id="group-sel"${info('inspector.group')}>
      <option value="">${say('inspector.group.none')}</option>
      ${state.board.groups.map((g) => `<option value="${esc(g.id)}" ${rec.data.in === g.id ? 'selected' : ''}>${esc(g.data.label ?? g.id)}</option>`).join('')}
    </select>` : ''}
    <h4>${say('inspector.line')}</h4>
    <textarea id="raw" spellcheck="false"${info('inspector.line')}>${esc(pretty(rec.data))}</textarea>
    <div class="row"><button id="raw-apply"${dressed('primary')}${info('inspector.apply')}>${say('inspector.apply')}</button><button id="raw-delete"${dressed('outline')}${info('inspector.delete')}>${say('inspector.delete')}</button></div>
    ${own.length ? `<h4>${say('inspector.issues')}</h4>${issuesHTML(own)}` : ''}`;
  $('#pin-btn')?.addEventListener('click', togglePin);
  $('#docs-btn')?.addEventListener('click', () => openDocs(rec.id));
  $('#group-sel')?.addEventListener('change', (ev) => {
    const v = ev.target.value;
    commit((b) => { b.update(rec, { in: v || null }); pruneEmptyGroups(b); });
  });
  $('#raw-delete').addEventListener('click', removeSelected);
  $('#raw-apply').addEventListener('click', () => {
    let data;
    try { data = JSON.parse($('#raw').value); } catch (e) { flash(say('said.line_invalid', { problem: e.message })); return; }
    try {
      commit((b) => {
        const oldId = rec.id;
        const newId = data[Object.keys(data).find((k) => ['node', 'edge', 'group', 'def', 'board'].includes(k))];
        if (newId != null && String(newId) !== oldId && rec.kind !== 'def') {
          b.rename(rec, String(newId));
        }
        b.replace(rec, data);
      });
      select(rec.id);
      $('#raw').blur();
      render();
    } catch (e) { flash(e.message); }
  });
  $('#raw').addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) $('#raw-apply').click();
    if (ev.key === 'Escape') { ev.target.blur(); renderPanel(); }
  });
}

function pretty(data) {
  // One key per line is easier to edit by hand; it is written back as a single line.
  return JSON.stringify(data, null, 1).replace(/\n\s*/g, '\n  ').replace(/\n  }$/, '\n}');
}

function issuesHTML(list) {
  return list.map((i) => `<div class="issue ${i.level}" data-id="${esc(i.id || '')}"${i.id ? info('inspector.issue') : ''}>${i.line ? `L${i.line}: ` : ''}${esc(i.msg)}</div>`).join('');
}

panel.addEventListener('click', (ev) => {
  const it = ev.target.closest('.issue');
  if (it?.dataset.id && state.board.get(it.dataset.id)) { select(it.dataset.id); render(); }
});

function renderIssues() {
  const issues = validate(state.board);
  const errors = issues.filter((i) => i.level === 'error').length;
  const el = $('#issues');
  el.textContent = issues.length ? say('bar.issues.count', { errors, warnings: issues.length - errors }) : '';
  el.hidden = !issues.length;
  el.className = errors ? 'bad' : '';
}
$('#issues').addEventListener('click', () => { select(null); panel.classList.remove('hidden'); render(); });

// ---------------------------------------------------------------------------
// View

function applyView() {
  const { x, y, k } = state.view;
  world.setAttribute('transform', `translate(${x},${y}) scale(${k})`);
  $('#zoom-reset').textContent = `${Math.round(k * 100)}%`;
  updateMinimapView();
  positionSelbar();
}

// ---- floating selection bar (group / ungroup) ------------------------------

const selbar = $('#selbar');
function renderSelbar() {
  const ids = selectedNodeIds();
  const rec = selectedRecord();
  let html = '';
  if (ids.length > 1) {
    html = `<span>${say('selection.count', { count: ids.length })}</span><button data-act="group"${dressed('ghost', 'small')}${info('selection.group')}>${say('selection.group')}</button>`;
    if (ids.some((id) => state.board.find('node', id).data.in)) html += `<button data-act="leave"${dressed('ghost', 'small')}${info('selection.leave')}>${say('selection.leave')}</button>`;
  } else if (rec?.kind === 'group') {
    html = `<button data-act="rename"${dressed('ghost', 'small')}${info('selection.rename')}>${say('selection.rename')}</button><button data-act="ungroup"${dressed('ghost', 'small')}${info('selection.ungroup')}>${say('selection.ungroup')}</button>`;
  } else if (rec?.kind === 'node' || rec?.kind === 'edge') {
    html = `<button data-act="docs"${dressed('ghost', 'small')}${info(rec.data.doc ? 'selection.docs' : 'selection.docs_add')}>${say(rec.data.doc ? 'selection.docs' : 'selection.docs_add')}</button><button data-act="discuss"${dressed('ghost', 'small')}${info('selection.discuss')}>${say('selection.discuss')}</button>`;
    if (rec.kind === 'node' && rec.data.in) html += `<button data-act="leave"${dressed('ghost', 'small')}${info('selection.leave')}>${say('selection.leave')}</button>`;
    if (rec.kind === 'edge' && ROUTE_KEYS.some((k) => k in rec.data)) html += `<button data-act="reroute"${dressed('ghost', 'small')}${info('selection.reroute')}>${say('selection.reroute')}</button>`;
  }
  selbar.innerHTML = html;
  selbar.hidden = !html || !!state.gesture;
  positionSelbar();
}

function openDocs(id) {
  const rec = state.board.get(id);
  if (!rec || (rec.kind !== 'node' && rec.kind !== 'edge')) return;
  if (rec.kind === 'edge' && !rec.data.label) {
    flash(say('said.edge_label'));
    startLabelEdit(id);
    return;
  }
  quietly(() => thread.close());
  if (state.selected !== id || state.extra.size) { select(id); render(); }
  docs.open(id, { write: !rec.data.doc });
  setSide('docs');
}

function startDiscussion(id) {
  const rec = state.board.get(id);
  if (!rec || (rec.kind !== 'node' && rec.kind !== 'edge')) return;
  quietly(() => docs.close());
  if (state.selected !== id || state.extra.size) { select(id); render(); }
  thread.start(id);
  setSide('thread');
}

function openDiscussion(id) {
  quietly(() => docs.close());
  const on = state.board.find('discussion', id)?.data.on;
  if (on && (state.selected !== on || state.extra.size)) { select(on); render(); }
  thread.open(id);
  setSide('thread');
}
function positionSelbar() {
  if (!selbar.innerHTML || !state.lay) return;
  const lay = state.lay;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity;
  const ids = selectedNodeIds();
  const rec = selectedRecord();
  if (rec?.kind === 'group') {
    const g = lay.groups.find((x) => x.id === rec.id);
    if (g) { x0 = g.x; x1 = g.x + g.w; y0 = g.y; }
  }
  if (rec?.kind === 'edge') {
    const e = lay.edges.find((x) => x.id === rec.id);
    if (e) { x0 = e.lx - 40; x1 = e.lx + 40; y0 = (e.lines.length ? e.ly - e.lh / 2 : e.ly) - 6; }
  }
  for (const id of ids) {
    const n = lay.nodes.find((x) => x.id === id);
    if (!n) continue;
    x0 = Math.min(x0, n.cx - n.w / 2); x1 = Math.max(x1, n.cx + n.w / 2); y0 = Math.min(y0, n.cy - n.h / 2);
  }
  if (!isFinite(x0)) { selbar.hidden = true; return; }
  const { x, y, k } = state.view;
  selbar.style.left = `${x + ((x0 + x1) / 2) * k}px`;
  selbar.style.top = `${Math.max(8, y + y0 * k - 44)}px`;
}
selbar.addEventListener('pointerdown', (ev) => ev.stopPropagation());
selbar.addEventListener('click', (ev) => {
  const act = ev.target.closest('[data-act]')?.dataset.act;
  if (act === 'group') groupSelection();
  if (act === 'reroute' && state.selected) {
    commit((b) => { const r = b.find('edge', state.selected); if (r) b.update(r, Object.fromEntries(ROUTE_KEYS.map((k) => [k, null]))); });
  }
  if (act === 'ungroup') ungroup();
  if (act === 'leave') leaveGroup();
  if (act === 'docs' && state.selected) openDocs(state.selected);
  if (act === 'discuss' && state.selected) startDiscussion(state.selected);
  if (act === 'rename' && state.selected) startLabelEdit(state.selected, { selectAll: true });
});

/** Zoom by a factor around a screen point (default: center of the canvas). */
function zoomBy(factor, mx, my) {
  const r = svg.getBoundingClientRect();
  if (mx == null) { mx = r.width / 2; my = r.height / 2; }
  const k0 = state.view.k;
  const k1 = Math.min(4, Math.max(0.1, k0 * factor));
  state.view.x = mx - ((mx - state.view.x) * k1) / k0;
  state.view.y = my - ((my - state.view.y) * k1) / k0;
  state.view.k = k1;
  applyView();
  hideEditorPosition();
}

// ---- minimap -----------------------------------------------------------------

const minimap = $('#minimap');
function minimapBox() {
  const b = state.bounds || { x: 0, y: 0, w: 100, h: 100 };
  const pad = 40;
  return { x: b.x - pad, y: b.y - pad, w: b.w + 2 * pad, h: b.h + 2 * pad };
}
function renderMinimap(content) {
  minimap.hidden = !state.minimap;
  if (!state.minimap) return;
  const m = minimapBox();
  $('#minimap-svg').setAttribute('viewBox', `${m.x} ${m.y} ${m.w} ${m.h}`);
  $('#minimap-svg').setAttribute('preserveAspectRatio', 'xMidYMid meet');
  $('#minimap-world').innerHTML = themed(content);
  updateMinimapView();
}
function updateMinimapView() {
  if (!state.minimap) return;
  const r = svg.getBoundingClientRect();
  const { x, y, k } = state.view;
  const v = $('#minimap-view');
  v.setAttribute('x', -x / k); v.setAttribute('y', -y / k);
  v.setAttribute('width', r.width / k); v.setAttribute('height', r.height / k);
}
function minimapPoint(ev) {
  const pt = $('#minimap-svg').createSVGPoint();
  pt.x = ev.clientX; pt.y = ev.clientY;
  return pt.matrixTransform($('#minimap-svg').getScreenCTM().inverse());
}
function centerOn(wx, wy) {
  const r = svg.getBoundingClientRect();
  state.view.x = r.width / 2 - wx * state.view.k;
  state.view.y = r.height / 2 - wy * state.view.k;
  applyView();
}
minimap.addEventListener('pointerdown', (ev) => {
  minimap.setPointerCapture(ev.pointerId);
  const p = minimapPoint(ev);
  centerOn(p.x, p.y);
  const move = (e) => { const q = minimapPoint(e); centerOn(q.x, q.y); };
  minimap.addEventListener('pointermove', move);
  minimap.addEventListener('pointerup', () => minimap.removeEventListener('pointermove', move), { once: true });
});
function toggleMinimap() {
  state.minimap = !state.minimap;
  storage.setItem('wb.minimap', state.minimap ? '1' : '0');
  render();
}
function toggleLegend() {
  commit((b) => {
    const rec = boardRecord(b);
    b.update(rec, { legend: rec.data.legend === false ? null : false });
  });
}

function fit() {
  const b = state.bounds;
  if (!b) return;
  const r = svg.getBoundingClientRect();
  const pad = 50;
  const k = Math.min(2, (r.width - 2 * pad) / Math.max(b.w, 1), (r.height - 2 * pad) / Math.max(b.h, 1));
  state.view.k = Math.max(0.1, k);
  state.view.x = (r.width - b.w * state.view.k) / 2 - b.x * state.view.k;
  state.view.y = (r.height - b.h * state.view.k) / 2 - b.y * state.view.k;
  applyView();
}

function toWorld(ev) {
  const r = svg.getBoundingClientRect();
  return [(ev.clientX - r.left - state.view.x) / state.view.k, (ev.clientY - r.top - state.view.y) / state.view.k];
}

svg.addEventListener('wheel', (ev) => {
  ev.preventDefault();
  if (ev.ctrlKey || ev.metaKey) {
    const r = svg.getBoundingClientRect();
    zoomBy(Math.exp(-ev.deltaY * 0.01), ev.clientX - r.left, ev.clientY - r.top);
    return;
  } else {
    state.view.x -= ev.deltaX;
    state.view.y -= ev.deltaY;
  }
  applyView();
  hideEditorPosition();
}, { passive: false });

// ---------------------------------------------------------------------------
// Pointer gestures: pan, drag node(s), connect

function hit(target) {
  const d = target.closest('[data-doc]');
  if (d) return { kind: 'doc', id: d.dataset.doc };
  const h = target.closest('[data-handle]');
  if (h) return { kind: 'handle', id: h.dataset.handle };
  const end = target.closest('[data-end]');
  if (end) return { kind: 'end', id: end.dataset.end };
  const via = target.closest('[data-via]');
  if (via) return { kind: 'via', id: via.dataset.via };
  const el = target.closest('[data-kind]');
  return el ? { kind: el.dataset.kind, id: el.dataset.id } : null;
}

svg.addEventListener('pointerdown', (ev) => {
  if (ev.button !== 0 && ev.button !== 1) return;
  if (!editor.hidden) commitLabelEdit();
  const h = hit(ev.target);
  const [wx, wy] = toWorld(ev);
  svg.setPointerCapture(ev.pointerId);

  // Pan: middle button, or Space + drag.
  if (ev.button === 1 || state.space) {
    ev.preventDefault();
    state.gesture = { type: 'pan', sx: ev.clientX, sy: ev.clientY, vx: state.view.x, vy: state.view.y };
    svg.classList.add('panning');
    return;
  }

  if (h?.kind === 'doc') {
    ev.preventDefault();
    select(h.id);
    render();
    openDocs(h.id);
    return;
  }

  // Double-click, detected here: the first click re-renders the element under
  // the pointer, so the browser's own dblclick event is unreliable.
  const key = h ? `${h.kind}:${h.id}` : 'bg';
  const now = performance.now();
  const last = state.lastDown;
  state.lastDown = { key, t: now, x: ev.clientX, y: ev.clientY };
  if (last && last.key === key && now - last.t < 450 && Math.hypot(ev.clientX - last.x, ev.clientY - last.y) < 8) {
    // Stop the mousedown default from moving focus (it would blur the label editor).
    ev.preventDefault();
    state.lastDown = null;
    state.gesture = null;
    requestAnimationFrame(() => onDoubleClick(h, wx, wy));
    return;
  }

  if (h?.kind === 'end' || h?.kind === 'via') {
    const cut = h.id.lastIndexOf('#');
    const edge = h.id.slice(0, cut), part = h.id.slice(cut + 1);
    state.gesture = { type: h.kind, edge, part, start: [wx, wy], snapshot: state.board.serialize(), moved: false };
    return;
  }

  if (h?.kind === 'discussion') {
    const rec = state.board.find('discussion', h.id);
    state.gesture = { type: 'disc', id: h.id, start: [wx, wy], orig: [rec?.data.dx || 0, rec?.data.dy || 0], snapshot: state.board.serialize(), moved: false };
    return;
  }

  if (h?.kind === 'legend') {
    const r = world.querySelector('.wb-legend rect');
    select(null);
    state.gesture = { type: 'legend', start: [wx, wy], orig: [Number(r.getAttribute('x')), Number(r.getAttribute('y'))], snapshot: state.board.serialize(), moved: false };
    svg.classList.add('panning');
    render();
    return;
  }

  if (h?.kind === 'node' && (ev.ctrlKey || ev.metaKey)) {
    toggleSelect(h.id);
    render();
    return;
  }
  if (h?.kind === 'handle' || (h?.kind === 'node' && ev.shiftKey)) {
    // Shift-drag connects; a Shift-click without moving adds to the selection.
    state.gesture = { type: 'connect', from: h.id, x: wx, y: wy, shiftClick: h.kind === 'node' };
    if (h.kind === 'handle') render();
    return;
  }
  if (h?.kind === 'node') {
    const ids = selectedNodeIds();
    const moving = ids.length > 1 && ids.includes(h.id) ? ids : [h.id];
    if (moving.length === 1) select(h.id);
    const orig = moving.map((id) => { const n = state.lay.nodes.find((x) => x.id === id); return [n.cx, n.cy]; });
    state.gesture = { type: 'move', ids: moving, start: [wx, wy], orig, snapshot: state.board.serialize(), moved: false, regroup: true };
    render();
    return;
  }
  if (h?.kind === 'group') {
    const members = groupMembers(h.id);
    select(h.id);
    state.gesture = {
      type: 'move', ids: members.map((n) => n.id), start: [wx, wy],
      orig: members.map((n) => [n.cx, n.cy]), snapshot: state.board.serialize(), moved: false,
    };
    render();
    return;
  }
  if (h?.kind === 'edge') {
    if (state.selected === h.id && !state.extra.size) {
      // Dragging a selected line adds a bend point there.
      state.gesture = { type: 'bend', edge: h.id, start: [wx, wy], snapshot: state.board.serialize(), moved: false, index: null };
      return;
    }
    select(h.id);
    state.gesture = null;
    render();
    return;
  }
  // Background: box-select (Shift adds to the current selection).
  if (!ev.shiftKey && (state.selected || state.extra.size)) { select(null); render(); }
  state.gesture = { type: 'marquee', start: [wx, wy], additive: ev.shiftKey, moved: false };
});

function onDoubleClick(h, wx, wy) {
  if (h?.kind === 'via') {
    const cut = h.id.lastIndexOf('#');
    const edge = h.id.slice(0, cut), i = Number(h.id.slice(cut + 1));
    commit((b) => {
      const rec = b.find('edge', edge);
      const via = (rec?.data.via || []).filter((_, k) => k !== i);
      if (rec) b.update(rec, { via: via.length ? via : null });
    });
    return;
  }
  if (h?.kind === 'end') return;
  if (h && (h.kind === 'node' || h.kind === 'edge' || h.kind === 'group')) {
    select(h.id);
    render();
    startLabelEdit(h.id);
  } else if (!h) {
    addNode({ x: wx, y: wy });
  }
}

function groupMembers(gid) {
  const inGroup = (rec) => {
    let g = rec.data.in;
    const seen = new Set();
    while (g && !seen.has(g)) { if (g === gid) return true; seen.add(g); g = state.board.find('group', g)?.data.in; }
    return false;
  };
  const ids = new Set(state.board.nodes.filter(inGroup).map((r) => r.id));
  return state.lay.nodes.filter((n) => ids.has(n.id));
}

svg.addEventListener('pointermove', (ev) => {
  const g = state.gesture;
  if (!g) return;
  if (g.type === 'pan') {
    state.view.x = g.vx + ev.clientX - g.sx;
    state.view.y = g.vy + ev.clientY - g.sy;
    applyView();
    return;
  }
  const [wx, wy] = toWorld(ev);
  if (g.type === 'move') {
    const dx = wx - g.start[0], dy = wy - g.start[1];
    if (!g.moved && Math.hypot(dx, dy) * state.view.k < 3) return;
    g.moved = true;
    g.ids.forEach((id, i) => {
      const rec = state.board.find('node', id);
      state.board.update(rec, { x: Math.round(g.orig[i][0] + dx), y: Math.round(g.orig[i][1] + dy) });
    });
    render();
    return;
  }
  if (g.type === 'marquee') {
    const [x0, y0] = g.start;
    if (!g.moved && Math.hypot(wx - x0, wy - y0) * state.view.k < 4) return;
    g.moved = true;
    g.end = [wx, wy];
    world.querySelector('.marquee')?.remove();
    world.insertAdjacentHTML('beforeend', `<rect class="marquee" x="${Math.min(x0, wx)}" y="${Math.min(y0, wy)}" width="${Math.abs(wx - x0)}" height="${Math.abs(wy - y0)}"/>`);
    return;
  }
  if (g.type === 'end') {
    if (!g.moved && Math.hypot(wx - g.start[0], wy - g.start[1]) * state.view.k < 3) return;
    g.moved = true;
    const rec = state.board.find('edge', g.edge);
    const end = rec && (g.part === 'from' ? rec.data.from : rec.data.to);
    const box = end && (state.lay.nodes.find((n) => n.id === end) || groupBox(end));
    if (!box) return;
    const { side, pos } = nearestSide(box, wx, wy);
    state.board.update(rec, g.part === 'from' ? { fromSide: side, fromPos: pos } : { toSide: side, toPos: pos });
    render();
    return;
  }
  if (g.type === 'via' || g.type === 'bend') {
    if (!g.moved && Math.hypot(wx - g.start[0], wy - g.start[1]) * state.view.k < 4) return;
    const rec = state.board.find('edge', g.edge);
    const e = state.lay.edges.find((x) => x.id === g.edge);
    if (!rec || !e) return;
    const via = (rec.data.via || []).map((p) => [...p]);
    if (g.type === 'bend' && g.index === null) g.index = bendIndex(e, g.start);
    const i = g.type === 'bend' ? g.index : Number(g.part);
    const p = [Math.round(wx), Math.round(wy)];
    if (g.type === 'bend' && !g.moved) via.splice(i, 0, p); else via[i] = p;
    g.moved = true;
    state.board.update(rec, { via });
    render();
    return;
  }
  if (g.type === 'disc') {
    const dx = wx - g.start[0], dy = wy - g.start[1];
    if (!g.moved && Math.hypot(dx, dy) * state.view.k < 3) return;
    g.moved = true;
    const rec = state.board.find('discussion', g.id);
    if (rec) state.board.update(rec, { dx: Math.round(g.orig[0] + dx) || null, dy: Math.round(g.orig[1] + dy) || null });
    render();
    return;
  }
  if (g.type === 'legend') {
    const dx = wx - g.start[0], dy = wy - g.start[1];
    if (!g.moved && Math.hypot(dx, dy) * state.view.k < 3) return;
    g.moved = true;
    state.board.update(boardRecord(state.board), { legendx: Math.round(g.orig[0] + dx), legendy: Math.round(g.orig[1] + dy) });
    render();
    return;
  }
  if (g.type === 'connect') {
    const n = state.lay.nodes.find((x) => x.id === g.from);
    world.querySelector('.ghost')?.remove();
    world.querySelectorAll('.drop-target').forEach((el) => el.classList.remove('drop-target'));
    const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.wb-node');
    if (over && over.dataset.id !== g.from) over.classList.add('drop-target');
    world.insertAdjacentHTML('beforeend', `<path class="ghost" d="M${n.cx},${n.cy} L${wx},${wy}"/>`);
    g.moved = true;
  }
});

svg.addEventListener('pointerup', (ev) => {
  const g = state.gesture;
  state.gesture = null;
  svg.classList.remove('panning');
  renderSelbar();
  if (!g) return;
  if (g.type === 'marquee') {
    world.querySelector('.marquee')?.remove();
    if (g.moved) {
      const [ax, ay] = g.start, [bx, by] = g.end;
      const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), y0 = Math.min(ay, by), y1 = Math.max(ay, by);
      const hits = state.lay.nodes.filter((n) => n.cx - n.w / 2 >= x0 && n.cx + n.w / 2 <= x1 && n.cy - n.h / 2 >= y0 && n.cy + n.h / 2 <= y1).map((n) => n.id);
      const ids = g.additive ? [...new Set([...selectedNodeIds(), ...hits])] : hits;
      state.selected = ids[0] ?? null;
      state.extra = new Set(ids.slice(1));
    }
    render();
  }
  if (g.type === 'disc' && !g.moved) openDiscussion(g.id);
  if (['move', 'legend', 'disc', 'end', 'via', 'bend'].includes(g.type) && g.moved) {
    if (g.type === 'move' && g.regroup) {
      const n = regroupAfterDrag(g.ids);
      if (n) flash(n === 1 ? say('said.joined') : say('said.joined_many', { count: n }));
    }
    // The live drag already mutated the board; record it as one undo step.
    const after = state.board.serialize();
    state.board = Board.parse(g.snapshot);
    commit((b) => { state.board = Board.parse(after); }, { snapshot: g.snapshot });
  }
  if (g.type === 'connect') {
    const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.wb-node');
    world.querySelector('.ghost')?.remove();
    if (over && over.dataset.id !== g.from) {
      const to = over.dataset.id;
      let id;
      commit((b) => { id = addEdgeData(b, g.from, to); });
      select(id);
      render();
    } else if (!over && g.moved) {
      const [wx, wy] = toWorld(ev);
      addNode({ x: wx, y: wy, from: g.from });
    } else if (g.shiftClick && !g.moved) {
      toggleSelect(g.from);
      render();
    } else {
      render();
    }
  }
  flushRemote();
});

function flushRemote() {
  if (state.pendingRemote && !state.gesture && editor.hidden) {
    const { text, version } = state.pendingRemote;
    state.pendingRemote = null;
    applyRemote(text, version);
  }
}

// ---------------------------------------------------------------------------
// Inline label editor

function startLabelEdit(id, { selectAll = false } = {}) {
  const rec = state.board.get(id);
  if (!rec) return;
  const label = rec.data.label ?? (rec.kind === 'edge' ? '' : rec.id);
  editor.value = label;
  editor.dataset.id = id;
  editor.hidden = false;
  positionEditor();
  editor.focus();
  if (selectAll || rec.kind !== 'node') editor.select();
}

function positionEditor() {
  const id = editor.dataset.id;
  const lay = state.lay;
  const { x: vx, y: vy, k } = state.view;
  let box;
  const n = lay.nodes.find((x) => x.id === id);
  const e = lay.edges.find((x) => x.id === id);
  const g = lay.groups.find((x) => x.id === id);
  if (n) box = { x: n.cx - n.w / 2, y: n.cy - n.h / 2, w: n.w, h: n.h };
  else if (e) box = { x: e.lx - 80, y: e.ly - 18, w: 160, h: 36 };
  else if (g) box = { x: g.x, y: g.y, w: Math.max(200, g.w / 2), h: 34 };
  if (!box) return;
  const w = Math.max(140, box.w * k), h = Math.max(36, box.h * k);
  Object.assign(editor.style, {
    left: `${vx + (box.x + box.w / 2) * k - w / 2}px`,
    top: `${vy + (box.y + box.h / 2) * k - h / 2}px`,
    width: `${w}px`,
    height: `${h}px`,
  });
}
function hideEditorPosition() { if (!editor.hidden) positionEditor(); }

function commitLabelEdit() {
  if (editor.hidden) return;
  const id = editor.dataset.id;
  const value = editor.value.trim();
  editor.hidden = true;
  const rec = state.board.get(id);
  if (rec) {
    commit((b) => {
      if (rec.kind === 'edge') b.update(rec, { label: value || null });
      else if (rec.kind === 'node' && value === '') b.update(rec, { label: null });
      else b.update(rec, { label: value });
      // A node made in the editor takes its id from its first real label.
      if ((rec.kind === 'node' || rec.kind === 'group') && state.fresh.has(id) && value) {
        const nid = slug(value);
        if (nid && nid !== id && !b.get(nid)) {
          b.rename(rec, nid);
          // Auto-named edges ("a-<old id>") follow the new id too.
          for (const e of b.edges) {
            const want = `${e.data.from}-${e.data.to}`;
            if ((e.id === `${e.data.from}-${id}` || e.id === `${id}-${e.data.to}`) && !b.get(want)) b.rename(e, want);
          }
          if (value === nid) b.update(rec, { label: null });
          select(nid);
        }
        state.fresh.delete(id);
      }
    });
  }
  svg.focus?.();
  flushRemote();
}

editor.addEventListener('keydown', (ev) => {
  ev.stopPropagation();
  if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); commitLabelEdit(); }
  if (ev.key === 'Escape') { editor.hidden = true; state.fresh.delete(editor.dataset.id); render(); flushRemote(); }
  if (ev.key === 'Tab') {
    ev.preventDefault();
    const id = editor.dataset.id;
    commitLabelEdit();
    const rec = state.board.get(state.selected || id);
    if (rec?.kind === 'node') addNode({ from: rec.id });
  }
});
editor.addEventListener('blur', () => setTimeout(commitLabelEdit, 0));

// ---------------------------------------------------------------------------
// Keyboard

document.addEventListener('keydown', (ev) => {
  if (settings.isOpen()) { if (ev.key === 'Escape') settings.close(); return; }
  const tag = document.activeElement?.tagName;
  if (tag === 'TEXTAREA' || tag === 'INPUT') return;
  const mod = ev.metaKey || ev.ctrlKey;
  if (mod && ev.key.toLowerCase() === 'z') { ev.preventDefault(); ev.shiftKey ? redo() : undo(); return; }
  if (mod && ev.key.toLowerCase() === 'y') { ev.preventDefault(); redo(); return; }
  if (mod && ev.key.toLowerCase() === 'g') { ev.preventDefault(); ev.shiftKey ? ungroup() : groupSelection(); return; }
  if (mod && ev.key.toLowerCase() === 'a') {
    ev.preventDefault();
    const ids = state.board.nodes.map((r) => r.id);
    state.selected = ids[0] ?? null;
    state.extra = new Set(ids.slice(1));
    render();
    return;
  }
  if (ev.key === ' ') { ev.preventDefault(); if (!state.space) { state.space = true; svg.classList.add('can-pan'); } return; }
  if (mod) return;
  const rec = selectedRecord();
  switch (ev.key) {
    case 'Delete': case 'Backspace': ev.preventDefault(); removeSelected(); break;
    case 'Escape': if (docs.isOpen()) docs.close(); if (thread.isOpen()) thread.close(); select(null); render(); break;
    case 'Enter': if (rec) { ev.preventDefault(); startLabelEdit(rec.id); } break;
    case 'Tab': if (rec?.kind === 'node') { ev.preventDefault(); addNode({ from: rec.id }); } break;
    case 'p': case 'P': togglePin(); break;
    case 'f': case 'F': fit(); break;
    case 'i': case 'I': togglePanel(); break;
    case 'd': case 'D': if (rec) { ev.preventDefault(); openDocs(rec.id); } break;
    case 'c': case 'C': if (rec) { ev.preventDefault(); startDiscussion(rec.id); } break;
    case 'm': case 'M': toggleMinimap(); break;
    case 'l': case 'L': toggleLegend(); break;
    case '+': case '=': zoomBy(1.2); break;
    case '-': case '_': zoomBy(1 / 1.2); break;
    case '0': zoomBy(1 / state.view.k); break;
    case 'ArrowLeft': case 'ArrowRight': case 'ArrowUp': case 'ArrowDown': {
      if (rec?.kind !== 'node') break;
      ev.preventDefault();
      const step = ev.shiftKey ? 40 : 10;
      const n = state.lay.nodes.find((x) => x.id === rec.id);
      const dx = ev.key === 'ArrowLeft' ? -step : ev.key === 'ArrowRight' ? step : 0;
      const dy = ev.key === 'ArrowUp' ? -step : ev.key === 'ArrowDown' ? step : 0;
      commit((b) => b.update(rec, { x: Math.round(n.cx + dx), y: Math.round(n.cy + dy) }));
      break;
    }
    default: {
      const m = /^Digit([1-9])$/.exec(ev.code);
      if (m) {
        const i = Number(m[1]) - 1;
        const name = ev.shiftKey ? state.edgeOrder?.[i] : state.paletteOrder?.[i];
        if (name) setType(name, ev.shiftKey ? 'edge' : 'node');
      }
    }
  }
});

document.addEventListener('keyup', (ev) => {
  if (ev.key === ' ') { state.space = false; svg.classList.remove('can-pan'); }
});

// ---------------------------------------------------------------------------
// Toolbar

$('#undo').onclick = undo;
$('#redo').onclick = redo;
$('#fit').onclick = fit;
$('#zoom-in').onclick = () => zoomBy(1.2);
$('#zoom-out').onclick = () => zoomBy(1 / 1.2);
$('#zoom-reset').onclick = () => { const k = state.view.k; zoomBy(1 / k); };
$('#minimap-toggle').onclick = toggleMinimap;
$('#legend-toggle').onclick = toggleLegend;
$('#settings-btn').onclick = () => settings.open();
$('#unpinall').onclick = () => commit((b) => {
  for (const r of b.nodes) if ('x' in r.data || 'y' in r.data) b.update(r, { x: null, y: null });
  // Bend points are board coordinates: they would not follow the new layout.
  for (const r of b.edges) if ('via' in r.data) b.update(r, { via: null });
});
$('#pinall').onclick = () => commit((b) => {
  for (const n of state.lay.nodes) b.update(b.find('node', n.id), { x: Math.round(n.cx), y: Math.round(n.cy) });
});
for (const kind of ['svg', 'png']) {
  $('#' + kind).onclick = async () => {
    const lay = layout(state.board);
    await prepareCharts(lay);
    const said = await exportAs(kind, renderSVG(lay));
    if (said) flash(said);
  };
}
$('#toggle-panel').onclick = togglePanel;
$('#types-toggle').onclick = () => {
  const main = $('main');
  main.classList.toggle('no-types');
  storage.setItem('wb.types', main.classList.contains('no-types') ? '0' : '1');
  render();
  updateMinimapView();
};

function togglePanel() {
  panel.classList.toggle('hidden');
  storage.setItem('wb.inspector', panel.classList.contains('hidden') ? '0' : '1');
  render();
}

let toastTimer;
function flash(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2500);
}

window.addEventListener('resize', () => { if (!editor.hidden) positionEditor(); updateMinimapView(); });

load();
