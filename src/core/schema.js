// Shapes, palette, built-in types, field lists and validation.

import { checkSketch } from './figures.js';
import { SIDE_NAMES } from './route.js';
import { say } from './words.js';

export const PALETTE = {
  gray:   { fill: '#e9ecef', stroke: '#495057', text: '#1f2937' },
  blue:   { fill: '#dbeafe', stroke: '#1d4ed8', text: '#1e3a8a' },
  green:  { fill: '#dcfce7', stroke: '#15803d', text: '#14532d' },
  red:    { fill: '#fee2e2', stroke: '#b91c1c', text: '#7f1d1d' },
  orange: { fill: '#ffedd5', stroke: '#c2410c', text: '#7c2d12' },
  yellow: { fill: '#fef9c3', stroke: '#a16207', text: '#713f12' },
  purple: { fill: '#f3e8ff', stroke: '#7e22ce', text: '#581c87' },
  teal:   { fill: '#ccfbf1', stroke: '#0f766e', text: '#134e4a' },
  pink:   { fill: '#fce7f3', stroke: '#be185d', text: '#831843' },
  white:  { fill: '#ffffff', stroke: '#1f2937', text: '#1f2937' },
  black:  { fill: '#1f2937', stroke: '#111827', text: '#ffffff' },
  none:   { fill: 'none', stroke: 'none', text: '#1f2937' },
};

export const INK = '#1f2937';
export const MUTED = '#6b7280';

/**
 * Shapes. w/h are default (minimum) sizes; tx/ty are the fraction of the
 * shape's box usable for text, which drives auto-sizing.
 */
export const SHAPES = {
  rect:     { w: 160, h: 64,  tx: 1,    ty: 1 },
  rounded:  { w: 160, h: 64,  tx: 1,    ty: 1 },
  pill:     { w: 160, h: 56,  tx: 0.86, ty: 1 },
  ellipse:  { w: 160, h: 80,  tx: 0.74, ty: 0.72 },
  circle:   { w: 100, h: 100, tx: 0.72, ty: 0.72 },
  diamond:  { w: 150, h: 100, tx: 0.56, ty: 0.56 },
  hexagon:  { w: 170, h: 72,  tx: 0.78, ty: 1 },
  cylinder: { w: 130, h: 84,  tx: 1,    ty: 0.72 },
  queue:    { w: 170, h: 60,  tx: 0.78, ty: 1 },   // horizontal cylinder
  document: { w: 150, h: 76,  tx: 1,    ty: 0.84 },
  note:     { w: 180, h: 90,  tx: 1,    ty: 1 },   // sticky note
  text:     { w: 40,  h: 24,  tx: 1,    ty: 1 },   // no border
};

export const EDGE_LINES = ['solid', 'dashed', 'dotted'];
export const EDGE_ARROWS = ['end', 'start', 'both', 'none'];
export const EDGE_ROUTES = ['curve', 'straight', 'elbow'];
export const DIRECTIONS = ['LR', 'TB', 'RL', 'BT'];

/** Built-in types, always available and overridable by a def of the same name. */
export const BUILTIN_DEFS = {
  box:  { def: 'box', shape: 'rounded', desc: 'Generic box (default node type)' },
  note: { def: 'note', shape: 'note', color: 'yellow', desc: 'Free-form note or comment' },
  label: { def: 'label', shape: 'text', desc: 'Plain text, no border' },
  flow: { def: 'flow', kind: 'edge', desc: 'Default connection' },
  sketch: { def: 'sketch', shape: 'rect', w: 260, h: 170, desc: 'Small drawing (its "draw" shapes)' },
  chart: { def: 'chart', shape: 'rect', w: 380, h: 240, desc: 'Chart (a Vega-Lite spec in "chart")' },
};

export const FIELDS = {
  board: {
    board: 'string', direction: 'string', legend: 'boolean', legendx: 'number', legendy: 'number', route: 'string', gap: 'number', desc: 'string',
  },
  def: {
    def: 'string', kind: 'string', desc: 'string',
    shape: 'string', w: 'number', h: 'number', maxw: 'number', color: 'string', fill: 'string', stroke: 'string',
    dash: 'boolean', text: 'string', bold: 'boolean',
    line: 'string', arrow: 'string', route: 'string', width: 'number',
  },
  node: {
    node: 'string', type: 'string', label: 'string', sub: 'string', desc: 'string', doc: 'string',
    x: 'number', y: 'number', w: 'number', h: 'number', in: 'string',
    shape: 'string', color: 'string', fill: 'string', stroke: 'string', dash: 'boolean', text: 'string', bold: 'boolean',
    draw: 'object', chart: 'object',
  },
  edge: {
    edge: 'string', from: 'string', to: 'string', label: 'string', type: 'string', desc: 'string', doc: 'string',
    line: 'string', arrow: 'string', route: 'string', color: 'string', width: 'number',
    fromSide: 'string', toSide: 'string', fromPos: 'number', toPos: 'number', via: 'object',
  },
  group: {
    group: 'string', label: 'string', in: 'string', desc: 'string', color: 'string',
  },
  discussion: {
    discussion: 'string', on: 'string', dx: 'number', dy: 'number',
  },
  comment: {
    comment: 'string', on: 'string', by: 'string', at: 'number', text: 'string',
  },
};

export function isColor(v) {
  return typeof v === 'string' && (v in PALETTE || /^#[0-9a-fA-F]{3,8}$/.test(v));
}

/** Resolve a color value for a given role ('fill' | 'stroke' | 'text'). */
export function color(v, role) {
  if (v == null) return undefined;
  if (v in PALETTE) return PALETTE[v][role];
  return v;
}

/** All defs (built-in + board) of a kind, keyed by name. */
export function defMap(board, kind = 'node') {
  const out = {};
  for (const [name, d] of Object.entries(BUILTIN_DEFS)) {
    if ((d.kind || 'node') === kind) out[name] = { ...d, builtin: true };
  }
  for (const r of board.defs) {
    if ((r.data.kind || 'node') === kind) out[r.id] = { ...r.data };
  }
  return out;
}

/**
 * Validate a board. Returns [{level: 'error'|'warn', line, id, msg}].
 */
export function validate(board) {
  const issues = [];
  const add = (level, r, msg) => issues.push({ level, line: r?.line, id: r?.id, msg });

  for (const r of board.records) {
    if (r.kind === 'invalid') add('error', r, r.error);
  }

  const boards = board.all('board');
  if (boards.length > 1) boards.slice(1).forEach((r) => add('error', r, say('issue.boards')));

  // Namespaces: defs on their own, everything else shared.
  const seen = new Map();
  const seenDefs = new Map();
  for (const r of board.records) {
    if (!['node', 'edge', 'group', 'def', 'discussion', 'comment'].includes(r.kind)) continue;
    if (!r.id) { add('error', r, say('issue.no_id', { kind: r.kind })); continue; }
    const map = r.kind === 'def' ? seenDefs : seen;
    if (map.has(r.id)) add('error', r, say('issue.duplicate', { id: r.id, line: map.get(r.id).line }));
    else map.set(r.id, r);
  }

  // Unknown fields / wrong types (catches typos like "lable").
  for (const r of board.records) {
    const fields = FIELDS[r.kind];
    if (!fields) continue;
    for (const [k, v] of Object.entries(r.data)) {
      if (!(k in fields)) { add('warn', r, say('issue.field', { field: k })); continue; }
      const t = fields[k];
      if (k === r.kind) continue;
      if (typeof v !== t) add('error', r, say('issue.type', { field: k, type: t }));
    }
    if (!['def', 'node', 'edge', 'group'].includes(r.kind)) continue;
    for (const k of ['color', 'fill', 'stroke', 'text']) {
      if (k in r.data && typeof r.data[k] === 'string' && !isColor(r.data[k])) {
        add('warn', r, say('issue.color', { field: k, value: r.data[k], names: Object.keys(PALETTE).join(', ') }));
      }
    }
  }

  const s = board.settings;
  if (s.direction && !DIRECTIONS.includes(s.direction)) add('error', boards[0], say('issue.direction', { names: DIRECTIONS.join(', ') }));

  for (const r of board.defs) {
    const kind = r.data.kind || 'node';
    if (!['node', 'edge'].includes(kind)) add('error', r, say('issue.def_kind'));
    if (r.data.shape && !SHAPES[r.data.shape]) add('error', r, say('issue.shape_of', { shape: r.data.shape, names: Object.keys(SHAPES).join(', ') }));
    checkEdgeStyle(r, add);
  }

  const nodeDefs = defMap(board, 'node');
  const edgeDefs = defMap(board, 'edge');
  const groupIds = new Set(board.groups.map((g) => g.id));
  const nodeIds = new Set(board.nodes.map((n) => n.id));

  for (const r of board.nodes) {
    const d = r.data;
    if (d.type && !nodeDefs[d.type]) add('error', r, say('issue.node_type', { type: d.type, names: Object.keys(nodeDefs).join(', ') }));
    if (d.shape && !SHAPES[d.shape]) add('error', r, say('issue.shape', { shape: d.shape }));
    if (('x' in d) !== ('y' in d)) add('error', r, say('issue.x_and_y'));
    if (d.in && !groupIds.has(d.in)) add('error', r, say('issue.group', { group: d.in }));
    if ('draw' in d) for (const m of checkSketch(d.draw)) add('error', r, m);
    if ('chart' in d) {
      if (!d.chart || Array.isArray(d.chart)) add('error', r, say('issue.chart'));
      else if (JSON.stringify(d.chart).includes('"url"')) add('warn', r, say('issue.chart_url'));
    }
    if ('draw' in d && 'chart' in d) add('error', r, say('issue.draw_and_chart'));
  }

  for (const r of board.edges) {
    const d = r.data;
    if (!d.from) add('error', r, say('issue.no_from'));
    else if (!nodeIds.has(d.from) && !groupIds.has(d.from)) add('error', r, say('issue.from', { id: d.from }));
    if (!d.to) add('error', r, say('issue.no_to'));
    else if (!nodeIds.has(d.to) && !groupIds.has(d.to)) add('error', r, say('issue.to', { id: d.to }));
    if (d.type && !edgeDefs[d.type]) add('error', r, say('issue.edge_type', { type: d.type, names: Object.keys(edgeDefs).join(', ') }));
    checkEdgeStyle(r, add);
    for (const k of ['fromSide', 'toSide']) {
      if (k in d && !SIDE_NAMES.includes(d[k])) add('error', r, say('issue.side', { field: k, names: SIDE_NAMES.join(', ') }));
    }
    for (const k of ['fromPos', 'toPos']) {
      if (typeof d[k] === 'number' && (d[k] < 0 || d[k] > 1)) add('error', r, say('issue.position', { field: k }));
    }
    if ('via' in d && !(Array.isArray(d.via) && d.via.every((p) => Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === 'number')))) {
      add('error', r, say('issue.via'));
    }
  }

  const edgeIds = new Set(board.edges.map((e) => e.id));
  const threadIds = new Set(board.discussions.map((d) => d.id));
  for (const r of board.discussions) {
    if (!r.data.on) add('error', r, say('issue.discussion_no_on'));
    else if (!nodeIds.has(r.data.on) && !edgeIds.has(r.data.on)) add('error', r, say('issue.discussion_on', { id: r.data.on }));
    if (!board.comments.some((c) => c.data.on === r.id)) add('warn', r, say('issue.discussion_empty'));
  }
  for (const r of board.comments) {
    if (!r.data.on) add('error', r, say('issue.comment_no_on'));
    else if (!threadIds.has(r.data.on)) add('error', r, say('issue.comment_on', { id: r.data.on }));
    if (typeof r.data.text !== 'string' || !r.data.text.trim()) add('error', r, say('issue.comment_no_text'));
    if (typeof r.data.at !== 'number') add('error', r, say('issue.comment_no_at'));
    if (!r.data.by) add('warn', r, say('issue.comment_no_by'));
  }

  for (const r of board.groups) {
    if (r.data.in && !groupIds.has(r.data.in)) add('error', r, say('issue.parent', { group: r.data.in }));
    // Cycle check.
    const chain = new Set([r.id]);
    let cur = r.data.in;
    while (cur) {
      if (chain.has(cur)) { add('error', r, say('issue.cycle')); break; }
      chain.add(cur);
      cur = board.find('group', cur)?.data.in;
    }
  }

  return issues;
}

function checkEdgeStyle(r, add) {
  const d = r.data;
  if (d.line && !EDGE_LINES.includes(d.line)) add('error', r, say('issue.line', { names: EDGE_LINES.join(', ') }));
  if (d.arrow && !EDGE_ARROWS.includes(d.arrow)) add('error', r, say('issue.arrow', { names: EDGE_ARROWS.join(', ') }));
  if (d.route && !EDGE_ROUTES.includes(d.route)) add('error', r, say('issue.route', { names: EDGE_ROUTES.join(', ') }));
}
