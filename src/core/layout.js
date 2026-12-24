// Layout: board -> positioned, sized, styled geometry ready to render.
//
// 1. Size every node from its type's default size, growing to fit its text.
// 2. Lay the whole graph out with dagre (layered / hierarchical).
// 3. Pinned nodes (those with x,y) go exactly where they were put. Unpinned
//    nodes that hang off pinned nodes follow them; others keep their
//    auto-layout position.
// 4. Overlaps are pushed apart; pinned nodes never move.
// 5. Groups wrap their members; edges are routed between final positions.

import dagre from '@dagrejs/dagre';
import { SHAPES, PALETTE, INK, MUTED, color, defMap } from './schema.js';
import { textWidth, wrap, maxLineWidth } from './measure.js';
import { routeEdges, placeLabels, SIDE_NAMES } from './route.js';
import { say } from './words.js';

export const LABEL_SIZE = 14;
export const LABEL_LH = 18;
export const SUB_SIZE = 12;
export const SUB_LH = 15;
export const EDGE_LABEL_SIZE = 12;
export const EDGE_LABEL_LH = 15;
const PAD_X = 14;
const PAD_Y = 10;
const GROUP_PAD = 18;
const GROUP_LABEL = 26;
const COLLIDE_MARGIN = 24;
const DISC_W = 220;

let cache = { key: null, value: null };

export function layout(board) {
  const settings = board.settings;
  const dir = settings.direction || 'LR';
  const horizontal = dir === 'LR' || dir === 'RL';
  const gap = typeof settings.gap === 'number' && settings.gap > 0 ? settings.gap : 1;
  const nodeDefs = defMap(board, 'node');
  const edgeDefs = defMap(board, 'edge');

  // ---- 1. nodes: style + size ------------------------------------------
  const nodes = new Map();
  for (const r of board.nodes) {
    if (!r.id || nodes.has(r.id)) continue;
    nodes.set(r.id, sizeNode(r, nodeDefs[r.data.type || 'box'] || nodeDefs.box));
  }

  // Groups that (transitively) contain at least one node.
  const groupRecs = new Map(board.groups.filter((g) => g.id).map((g) => [g.id, g]));
  const parentOf = (id, isGroup) => {
    const rec = isGroup ? groupRecs.get(id) : board.find('node', id);
    const p = rec?.data.in;
    return p && groupRecs.has(p) ? p : undefined;
  };
  const liveGroups = new Set();
  for (const n of nodes.values()) {
    let g = parentOf(n.id, false);
    const guard = new Set();
    while (g && !guard.has(g)) { guard.add(g); liveGroups.add(g); g = parentOf(g, true); }
  }

  // An edge may end at a group (its box). For layout it stands in for one of
  // the group's nodes; it is routed to the box once groups are sized.
  const repOf = new Map();
  for (const n of nodes.values()) {
    let g = parentOf(n.id, false);
    const guard = new Set();
    while (g && !guard.has(g)) { guard.add(g); if (!repOf.has(g)) repOf.set(g, n.id); g = parentOf(g, true); }
  }
  const nodeOf = (id) => (nodes.has(id) ? id : repOf.get(id));

  // ---- edges: style + label size -----------------------------------------
  const edges = [];
  for (const r of board.edges) {
    const d = r.data;
    if (!nodeOf(d.from) || !nodeOf(d.to)) continue;
    const def = edgeDefs[d.type || 'flow'] || edgeDefs.flow;
    const label = d.label ?? '';
    const lines = label ? wrap(label, 170, EDGE_LABEL_SIZE) : [];
    const hasDoc = !!(d.doc && String(d.doc).trim()) && lines.length > 0;
    edges.push({
      id: r.id, from: d.from, to: d.to, a: nodeOf(d.from), b: nodeOf(d.to), type: d.type || 'flow', desc: d.desc ?? def.desc,
      label, lines, doc: hasDoc,
      // Room after the label for the docs icon.
      lw: lines.length ? Math.ceil(maxLineWidth(lines, EDGE_LABEL_SIZE)) + 10 + (hasDoc ? 18 : 0) : 0,
      lh: lines.length ? lines.length * EDGE_LABEL_LH + 4 : 0,
      line: d.line ?? def.line ?? 'solid',
      arrow: d.arrow ?? def.arrow ?? 'end',
      route: d.route ?? def.route ?? settings.route ?? 'curve',
      stroke: color(d.color ?? def.color, 'stroke') ?? INK,
      width: d.width ?? def.width ?? 1.5,
      fromSide: SIDE_NAMES.includes(d.fromSide) ? d.fromSide : null,
      toSide: SIDE_NAMES.includes(d.toSide) ? d.toSide : null,
      fromPos: typeof d.fromPos === 'number' ? Math.min(1, Math.max(0, d.fromPos)) : null,
      toPos: typeof d.toPos === 'number' ? Math.min(1, Math.max(0, d.toPos)) : null,
      via: Array.isArray(d.via) ? d.via.filter((p) => Array.isArray(p) && typeof p[0] === 'number' && typeof p[1] === 'number') : [],
    });
  }

  // ---- 2. dagre ----------------------------------------------------------
  const key = JSON.stringify([
    dir, gap,
    [...nodes.values()].map((n) => [n.id, n.w, n.h, parentOf(n.id, false)]),
    [...liveGroups].map((g) => [g, parentOf(g, true)]),
    edges.map((e) => [e.id, e.from, e.to, e.lw, e.lh]),
  ]);
  let base;
  if (cache.key === key) {
    base = cache.value;
  } else {
    const g = new dagre.graphlib.Graph({ compound: true, multigraph: true });
    g.setGraph({ rankdir: dir, nodesep: 46 * gap, ranksep: 90 * gap, edgesep: 24, marginx: 0, marginy: 0 });
    g.setDefaultEdgeLabel(() => ({}));
    for (const n of nodes.values()) g.setNode(n.id, { width: n.w, height: n.h });
    for (const gid of liveGroups) g.setNode(gid, {});
    for (const n of nodes.values()) { const p = parentOf(n.id, false); if (p) g.setParent(n.id, p); }
    for (const gid of liveGroups) { const p = parentOf(gid, true); if (p) g.setParent(gid, p); }
    for (const e of edges) {
      if (e.a === e.b) continue;
      g.setEdge(e.a, e.b, { width: e.lw, height: e.lh, labelpos: 'c' }, e.id);
    }
    dagre.layout(g);
    base = new Map();
    for (const n of nodes.values()) {
      const p = g.node(n.id);
      base.set(n.id, { x: p.x, y: p.y });
    }
    cache = { key, value: base };
  }

  // ---- 3. pins -------------------------------------------------------------
  const pinned = [...nodes.values()].filter((n) => n.pinned);
  for (const n of nodes.values()) {
    const b = base.get(n.id);
    n.cx = b.x; n.cy = b.y;
  }
  if (pinned.length) {
    const adj = new Map([...nodes.keys()].map((id) => [id, []]));
    for (const e of edges) {
      if (e.a === e.b) continue;
      adj.get(e.a).push(e.b);
      adj.get(e.b).push(e.a);
    }
    // An unpinned node follows the average shift of its pinned neighbors,
    // scaled by (pinned neighbors / all neighbors)^2: a node that only hangs
    // off pinned nodes (a leaf, or a new node an agent just connected) follows
    // them fully; a node with its own unpinned connections barely moves.
    for (const n of nodes.values()) {
      if (n.pinned) continue;
      const nbrs = [...new Set(adj.get(n.id))];
      const pins = nbrs.map((id) => nodes.get(id)).filter((m) => m.pinned);
      if (!pins.length) continue;
      let sx = 0, sy = 0;
      for (const m of pins) { const b = base.get(m.id); sx += m.px - b.x; sy += m.py - b.y; }
      const share = (pins.length / nbrs.length) ** 2;
      n.cx += (sx / pins.length) * share;
      n.cy += (sy / pins.length) * share;
    }
    for (const n of pinned) { n.cx = n.px; n.cy = n.py; }
    // ---- 4. resolve overlaps ---------------------------------------------
    resolveOverlaps([...nodes.values()]);
  }

  // ---- 5. groups -----------------------------------------------------------
  const groups = [];
  const depthOf = (gid) => { let d = 0, p = parentOf(gid, true); while (p && d < 50) { d++; p = parentOf(p, true); } return d; };
  const groupBoxes = new Map();
  const ordered = [...liveGroups].sort((a, b) => depthOf(b) - depthOf(a)); // deepest first
  for (const gid of ordered) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of nodes.values()) {
      if (parentOf(n.id, false) !== gid) continue;
      x0 = Math.min(x0, n.cx - n.w / 2); x1 = Math.max(x1, n.cx + n.w / 2);
      y0 = Math.min(y0, n.cy - n.h / 2); y1 = Math.max(y1, n.cy + n.h / 2);
    }
    for (const [cid, b] of groupBoxes) {
      if (parentOf(cid, true) !== gid) continue;
      x0 = Math.min(x0, b.x); x1 = Math.max(x1, b.x + b.w);
      y0 = Math.min(y0, b.y); y1 = Math.max(y1, b.y + b.h);
    }
    const rec = groupRecs.get(gid);
    const label = rec.data.label ?? gid;
    const box = { x: x0 - GROUP_PAD, y: y0 - GROUP_PAD - GROUP_LABEL, w: 0, h: 0 };
    box.w = Math.max(x1 - x0 + 2 * GROUP_PAD, textWidth(label, 13, true) + 24);
    box.h = y1 - y0 + 2 * GROUP_PAD + GROUP_LABEL;
    groupBoxes.set(gid, box);
    const c = rec.data.color;
    groups.push({
      id: gid, ...box, label, desc: rec.data.desc, depth: depthOf(gid),
      stroke: c ? PALETTE[c]?.stroke ?? c : '#9ca3af',
      fill: c ? PALETTE[c]?.fill ?? 'none' : '#f9fafb',
    });
  }
  groups.sort((a, b) => a.depth - b.depth);

  // ---- 6. edges --------------------------------------------------------------
  const ends = new Map(nodes);
  for (const g of groups) {
    // The group's title, which lines keep clear of.
    const lw = textWidth(g.label, 13, true) + 8;
    const label = { id: `${g.id}\u0000label`, cx: g.x + 8 + lw / 2, cy: g.y + 13, w: lw, h: 20 };
    ends.set(g.id, { id: g.id, cx: g.x + g.w / 2, cy: g.y + g.h / 2, w: g.w, h: g.h, shape: 'rect', isGroup: true, label });
  }
  const inGroup = (nodeId, gid) => {
    let p = parentOf(nodeId, false);
    for (let k = 0; p && k < 50; k++) { if (p === gid) return true; p = parentOf(p, true); }
    return false;
  };
  routeEdges(edges, ends, dir, inGroup);
  placeLabels(edges, [...nodes.values()]);

  // ---- bounds ----------------------------------------------------------------
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = (ax, ay, bx, by) => { x0 = Math.min(x0, ax); y0 = Math.min(y0, ay); x1 = Math.max(x1, bx); y1 = Math.max(y1, by); };
  for (const n of nodes.values()) grow(n.cx - n.w / 2, n.cy - n.h / 2, n.cx + n.w / 2, n.cy + n.h / 2);
  for (const g of groups) grow(g.x, g.y, g.x + g.w, g.y + g.h);
  for (const e of edges) {
    for (const p of e.bbox) grow(p[0], p[1], p[0], p[1]);
    if (e.lines.length) grow(e.lx - e.lw / 2, e.ly - e.lh / 2, e.lx + e.lw / 2, e.ly + e.lh / 2);
  }
  if (!isFinite(x0)) { x0 = 0; y0 = 0; x1 = 0; y1 = 0; }

  // ---- discussions: small cards attached to a node or edge -------------------
  // Not part of the bounds: exports leave them out, the editor adds them.
  const discussions = [];
  const stack = new Map();
  for (const r of board.discussions) {
    const target = r.data.on;
    const n = nodes.get(target);
    const e = n ? null : edges.find((x) => x.id === target);
    if (!n && !e) continue;
    const comments = board.commentsOf(r.id);
    const first = comments[0];
    const raw = first ? String(first.data.text).replace(/\s+/g, ' ').trim() : '';
    const excerpt = raw.length > 100 ? raw.slice(0, 100).replace(/\s+\S*$/, '') + '…' : raw;
    const lines = excerpt ? wrap(excerpt, DISC_W - 20, 12).slice(0, 5) : [say('drawn.no_comments')];
    const h = 10 + 15 + 4 + lines.length * 15 + 6 + 15 + 8;
    // Anchor: a node's top-right corner, or an edge's label / midpoint.
    const ax = n ? n.cx + n.w / 2 - 6 : e.lx;
    const ay = n ? n.cy - n.h / 2 + 6 : e.ly - (e.lh || 0) / 2;
    const k = stack.get(target) || 0;
    stack.set(target, k + h + 8);
    const x = ax + 16 + (r.data.dx || 0);
    const y = ay - 16 - h - k + (r.data.dy || 0);
    discussions.push({
      id: r.id, on: target, x, y, w: DISC_W, h, ax, ay, lines,
      by: first?.data.by || '', at: first?.data.at, replies: Math.max(0, comments.length - 1), count: comments.length,
    });
  }

  return {
    settings, direction: dir,
    nodes: [...nodes.values()], edges, groups, discussions,
    bounds: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 },
    nodeDefs, edgeDefs,
  };
}

// ---------------------------------------------------------------------------

function sizeNode(r, def) {
  const d = r.data;
  const shape = SHAPES[d.shape] ? d.shape : SHAPES[def.shape] ? def.shape : 'rounded';
  const sh = SHAPES[shape];
  const pick = (k, role) => {
    if (d[k] != null) return color(d[k], role);
    if (d.color != null) return color(d.color, role);
    if (def[k] != null) return color(def[k], role);
    if (def.color != null) return color(def.color, role);
    return undefined;
  };
  const isText = shape === 'text';
  const fill = pick('fill', 'fill') ?? (isText ? 'none' : '#ffffff');
  const stroke = pick('stroke', 'stroke') ?? (isText ? 'none' : INK);
  const textColor = d.text != null ? color(d.text, 'text') : def.text != null ? color(def.text, 'text')
    : (d.color ?? def.color) ? color(d.color ?? def.color, 'text') : INK;
  const bold = d.bold ?? def.bold ?? false;

  const figKind = d.chart != null ? 'chart' : d.draw != null ? 'sketch'
    : (d.type === 'chart' || d.type === 'sketch') ? d.type : null;
  if (figKind) return sizeFigure(r, def, figKind, { shape, fill, stroke, textColor });

  const label = d.label ?? r.id;
  const sub = d.sub ?? '';
  const fixedW = typeof d.w === 'number';
  const fixedH = typeof d.h === 'number';
  const minW = fixedW ? d.w : def.w ?? sh.w;
  const minH = fixedH ? d.h : def.h ?? sh.h;
  const maxW = Math.max(minW, def.maxw ?? (shape === 'note' ? minW : Math.max(260, minW)));

  const natural = Math.max(
    maxLineWidth(String(label).split('\n'), LABEL_SIZE, bold),
    sub ? maxLineWidth(String(sub).split('\n'), SUB_SIZE) : 0,
  );
  let w;
  if (fixedW) w = minW;
  else if (isText) w = Math.max(minW, Math.min(natural + 8, maxW));
  else w = Math.min(Math.max(minW, (natural + 2 * PAD_X) / sh.tx), maxW);
  const wrapW = Math.max(20, isText ? w - 8 : w * sh.tx - 2 * PAD_X);
  const lines = wrap(label, wrapW, LABEL_SIZE, bold);
  const subLines = sub ? wrap(sub, wrapW, SUB_SIZE) : [];
  const textH = lines.length * LABEL_LH + (subLines.length ? 4 + subLines.length * SUB_LH : 0);
  let h = fixedH ? minH : Math.max(minH, (textH + 2 * PAD_Y) / sh.ty);
  if (isText && !fixedH) h = Math.max(minH, textH + 6);
  if (shape === 'circle') { const s = Math.max(w, h); w = s; h = s; }
  w = Math.ceil(w / 2) * 2;
  h = Math.ceil(h / 2) * 2;

  const pinned = typeof d.x === 'number' && typeof d.y === 'number';
  return {
    id: r.id, type: d.type || 'box', shape, label, sub, desc: d.desc ?? def.desc,
    doc: !!(d.doc && String(d.doc).trim()),
    lines, subLines, textH,
    w, h, fill, stroke, textColor, subColor: textColor === INK ? MUTED : textColor,
    dash: d.dash ?? def.dash ?? false, bold,
    align: shape === 'note' ? 'left' : 'center',
    pinned, px: d.x, py: d.y,
  };
}

// A figure (sketch or chart): a title at the top, the drawing below it.
// Size comes from the type (or w/h), never from the content.
const FIG_PAD = 10, FIG_TITLE = 13, FIG_TITLE_LH = 17;
function sizeFigure(r, def, kind, st) {
  const d = r.data;
  const dw = kind === 'chart' ? 380 : 260, dh = kind === 'chart' ? 240 : 170;
  const w = Math.ceil(Math.max(60, typeof d.w === 'number' ? d.w : def.w ?? dw) / 2) * 2;
  const label = d.label ?? '';
  const lines = label ? wrap(label, w - 2 * FIG_PAD, FIG_TITLE, true) : [];
  const headH = lines.length ? lines.length * FIG_TITLE_LH + 4 : 0;
  const h = Math.ceil(Math.max(40 + headH, typeof d.h === 'number' ? d.h : def.h ?? dh) / 2) * 2;
  const pinned = typeof d.x === 'number' && typeof d.y === 'number';
  return {
    id: r.id, type: d.type || 'box', shape: st.shape === 'rounded' ? 'rounded' : 'rect', label, sub: '',
    desc: d.desc ?? def.desc, doc: !!(d.doc && String(d.doc).trim()),
    lines, subLines: [], textH: headH, w, h, fill: st.fill, stroke: st.stroke,
    textColor: st.textColor, subColor: MUTED, dash: d.dash ?? def.dash ?? false, bold: true, align: 'left',
    pinned, px: d.x, py: d.y,
    figure: {
      kind, draw: d.draw, chart: d.chart, headH, pad: FIG_PAD, title: FIG_TITLE, titleLH: FIG_TITLE_LH,
      area: { w: w - 2 * FIG_PAD, h: h - 2 * FIG_PAD - headH },
    },
  };
}

function resolveOverlaps(list) {
  for (let iter = 0; iter < 80; iter++) {
    let moved = false;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        if (a.pinned && b.pinned) continue;
        const ox = (a.w + b.w) / 2 + COLLIDE_MARGIN - Math.abs(a.cx - b.cx);
        const oy = (a.h + b.h) / 2 + COLLIDE_MARGIN - Math.abs(a.cy - b.cy);
        if (ox <= 0 || oy <= 0) continue;
        moved = true;
        const wa = a.pinned ? 0 : b.pinned ? 1 : 0.5;
        const wb = 1 - wa;
        if (ox < oy) {
          const s = a.cx < b.cx || (a.cx === b.cx && i < j) ? -1 : 1;
          a.cx += s * ox * wa; b.cx -= s * ox * wb;
        } else {
          const s = a.cy < b.cy || (a.cy === b.cy && i < j) ? -1 : 1;
          a.cy += s * oy * wa; b.cy -= s * oy * wb;
        }
      }
    }
    if (!moved) break;
  }
}

const r1 = (v) => Math.round(v * 10) / 10;
const f = (p) => `${r1(p[0])},${r1(p[1])}`;
