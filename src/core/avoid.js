// Line routing with libavoid (Adaptagrams: the connector router used by
// Inkscape and Dunnart), compiled to WebAssembly by libavoid-js.
//
// First pass: libavoid routes every line at once, orthogonally, around every
// box. For each line it picks the cheapest side of each end box (left/right are
// preferred in a left-to-right board, top/bottom in a top-to-bottom one, but
// any side works when that is shorter), then "nudges" lines that would share a
// run or a port into separate parallel tracks. "elbow" lines keep that route.
//
// Second pass, for "curve" lines: keep the chosen sides, spread the ends on
// each side in the order their lines leave, and draw the line straight when
// nothing is in the way, or else the shortest way round, with soft corners.
//
// Load it once with installAvoid(Avoid) (see src/panel/engines.ts and
// the editor); until then routeEdges uses the simpler built-in router.

import { setRouter, selfLoop, straight, polyline, simplify, outlineX, outlineY } from './route.js';

const BUFFER = 12;      // clearance kept around boxes
const TRACK = 10;       // spacing of lines sharing a run
const BEND = 60;        // cost of a bend, in px of length
const CROSS_AXIS = 40;  // extra cost of leaving across the board's direction
const CROSSING = 200;   // cost of crossing another line (the slow part)
const RADIUS = { curve: 18, elbow: 6 };
const PORT_GAP = 22;    // spacing of ends sharing a side
const CORNER = 40;      // corner radius of a "curve" line bending round a box

// Draft mode skips the crossing penalty: about three times faster, for
// re-routing on every frame while something is dragged.
let draft = false;
export function setAvoidDraft(on) { draft = !!on; }

export function installAvoid(Avoid) {
  setRouter((edges, ends, direction, inGroup) => routeAvoid(Avoid, edges, ends, direction, inGroup));
}

function routeAvoid(Avoid, edges, ends, direction, inGroup) {
  const D = Avoid.ConnDirFlag;
  const DIR = { left: D.ConnDirLeft, right: D.ConnDirRight, top: D.ConnDirUp, bottom: D.ConnDirDown };
  const horizontal = direction === 'LR' || direction === 'RL';

  const router = new Avoid.Router(Avoid.RouterFlag.OrthogonalRouting);
  try {
    const P = Avoid.RoutingParameter, O = Avoid.RoutingOption;
    router.setRoutingParameter(P.shapeBufferDistance, BUFFER);
    router.setRoutingParameter(P.idealNudgingDistance, TRACK);
    router.setRoutingParameter(P.segmentPenalty, BEND);
    router.setRoutingParameter(P.crossingPenalty, draft ? 0 : CROSSING);
    router.setRoutingParameter(P.fixedSharedPathPenalty, 0);
    router.setRoutingOption(O.nudgeOrthogonalSegmentsConnectedToShapes, true);
    router.setRoutingOption(O.nudgeSharedPathsWithCommonEndPoint, true);
    router.setRoutingOption(O.performUnifyingNudgingPreprocessingStep, true);
    router.setRoutingOption(O.penaliseOrthogonalSharedPathsAtConnEnds, true);
    router.setRoutingOption(O.nudgeOrthogonalTouchingColinearSegments, false);

    // ---- shapes, with a pin in the middle of each side -----------------------
    const shapes = new Map();
    const sidePins = [['left', 0, 0.5], ['right', 1, 0.5], ['top', 0.5, 0], ['bottom', 0.5, 1]];
    for (const n of ends.values()) {
      if (n.isGroup) {
        if (n.label) router.addShape({ x: n.label.cx - n.label.w / 2, y: n.label.cy - n.label.h / 2, width: n.label.w, height: n.label.h });
        continue;
      }
      const s = router.addShape({ x: n.cx - n.w / 2, y: n.cy - n.h / 2, width: n.w, height: n.h });
      for (const [side, x, y] of sidePins) {
        const across = horizontal ? side === 'top' || side === 'bottom' : side === 'left' || side === 'right';
        const any = s.addPin({ classId: 1, x, y, directions: DIR[side] });
        any.setExclusive(false);
        if (across) any.setConnectionCost(CROSS_AXIS);
      }
      shapes.set(n.id, { s, n, next: 2, used: new Set(sidePins.map(([, x, y]) => `${x},${y}`)) });
    }

    // ---- connectors ------------------------------------------------------------
    const conns = [];
    for (const e of edges) {
      const a = ends.get(e.from), b = ends.get(e.to);
      if (!a || !b) continue;
      if (a === b) { selfLoop(e, a); continue; }
      const via = e.via || [];
      if (e.route === 'straight') {
        if (!via.length && !e.fromSide && !e.toSide) straight(e, a, b);
        else polyline(e, [facing(a, via[0] ? pt(via[0]) : b, e.fromSide, e.fromPos), ...via, facing(b, via.length ? pt(via[via.length - 1]) : a, e.toSide, e.toPos)], 0);
        continue;
      }
      const src = connEnd(a, via.length ? pt(via[0]) : b, e.fromSide, e.fromPos);
      const dst = connEnd(b, via.length ? pt(via[via.length - 1]) : a, e.toSide, e.toPos);
      const c = router.addConnector(src, dst);
      c.setRoutingType(Avoid.ConnType.ConnType_Orthogonal);
      if (via.length) c.setRoutingCheckpoints(via.map(([x, y]) => ({ x, y })));
      conns.push({ e, c, a, b });
    }
    router.processTransaction();

    const routes = new Map();
    for (const { e, c, a, b } of conns) {
      let pts = c.displayRoute().map((p) => [p.x, p.y]);
      if (pts.length < 2) return false;
      pts = simplify(pts);
      routes.set(e, { pts, a, b });
      if (e.route === 'elbow') {
        pts[0] = onOutline(a, pts[0], pts[1]);
        pts[pts.length - 1] = onOutline(b, pts[pts.length - 1], pts[pts.length - 2]);
        polyline(e, pts, RADIUS[e.route] ?? RADIUS.curve);
      }
    }
    // "curve" lines: straight where they can be (second pass, below); the
    // orthogonal routes are kept only if that fails.
    const curves = conns.filter(({ e }) => e.route !== 'elbow');
    curves.horizontal = horizontal;
    if (curves.length && !routeDirect(curves, routes, ends)) {
      for (const { e } of curves) {
        const { pts, a, b } = routes.get(e);
        pts[0] = onOutline(a, pts[0], pts[1]);
        pts[pts.length - 1] = onOutline(b, pts[pts.length - 1], pts[pts.length - 2]);
        polyline(e, pts, RADIUS.curve);
      }
    }
    return true;

    // A connector end: a node's pins, or a point on a group's border.
    function connEnd(box, other, side, pos) {
      if (box.isGroup) {
        const sd = side || facingSide(box, other);
        const p = borderPoint(box, sd, pos, other);
        return { x: p[0], y: p[1], directions: DIR[sd] };
      }
      const sh = shapes.get(box.id);
      if (!side && typeof pos !== 'number') return { shape: sh.s, pin: 1 };
      // A pin of its own. libavoid fails on two pins at the very same point,
      // so a pin that would land on another moves by a hair.
      const sd = side || facingSide(box, other);
      let u = typeof pos === 'number' ? pos : 0.5;
      const at = (v) => (sd === 'left' ? [0, v] : sd === 'right' ? [1, v] : sd === 'top' ? [v, 0] : [v, 1]);
      while (sh.used.has(at(u).join(','))) u += 0.0005;
      sh.used.add(at(u).join(','));
      const classId = sh.next++;
      const [x, y] = at(u);
      sh.s.addPin({ classId, x, y, directions: DIR[sd] }).setExclusive(false);
      return { shape: sh.s, pin: classId };
    }
  } finally {
    router.delete();
  }
  void inGroup;
}

const pt = ([x, y]) => ({ cx: x, cy: y, w: 0, h: 0 });

function facingSide(box, other) {
  const dx = other.cx - box.cx, dy = other.cy - box.cy;
  return Math.abs(dx) / (box.w || 1) >= Math.abs(dy) / (box.h || 1) ? (dx >= 0 ? 'right' : 'left') : (dy >= 0 ? 'bottom' : 'top');
}

/** A point on a box's side: at pos (0–1) if given, else level with the other end, kept inside the side. */
function borderPoint(box, side, pos, other) {
  const x0 = box.cx - box.w / 2, y0 = box.cy - box.h / 2;
  const clamp = (v, lo, hi) => Math.max(lo + 8, Math.min(hi - 8, v));
  if (side === 'left' || side === 'right') {
    const y = typeof pos === 'number' ? y0 + pos * box.h : clamp(other.cy, y0, y0 + box.h);
    return [side === 'left' ? x0 : x0 + box.w, y];
  }
  const x = typeof pos === 'number' ? x0 + pos * box.w : clamp(other.cx, x0, x0 + box.w);
  return [x, side === 'top' ? y0 : y0 + box.h];
}

/** A straight line's end on a box: on the given or facing side. */
function facing(box, other, side, pos) {
  const sd = side || facingSide(box, other);
  return onOutline(box, borderPoint(box, sd, typeof pos === 'number' ? pos : 0.5, other), [other.cx, other.cy]);
}

/** Slide a port that sits on a box's bounding side onto a round or diamond outline. */
function onOutline(box, p, next) {
  if (!(box.shape === 'ellipse' || box.shape === 'circle' || box.shape === 'diamond') || box.isGroup) return p;
  const horizontalRun = Math.abs(next[1] - p[1]) < 0.5;
  if (horizontalRun) return [outlineX(box, p[1], Math.sign(next[0] - box.cx) || 1), p[1]];
  return [p[0], outlineY(box, p[0], Math.sign(next[1] - box.cy) || 1)];
}

/**
 * Second pass for "curve" lines: keep the sides the orthogonal pass chose,
 * spread the ends along each side in the order of where their lines go (so a
 * fan cannot cross itself), then take the shortest path through the gaps
 * between boxes (a visibility graph over the corners of nearby boxes). A line
 * is straight when nothing is in the way and bends only round boxes.
 */
function routeDirect(curves, routes, ends) {
  const boxes = [...ends.values()].map((n) => (n.isGroup ? n.label : n)).filter(Boolean);
  const horizontal = curves.horizontal;
  const sideOf = (p, q) => (Math.abs(q[0] - p[0]) > Math.abs(q[1] - p[1]) ? (q[0] > p[0] ? 'right' : 'left') : (q[1] > p[1] ? 'bottom' : 'top'));
  // ---- ends: side from the first pass, place along it spread out ----------------
  const bySide = new Map();
  const plan = new Map();
  for (const { e, a, b } of curves) {
    const { pts } = routes.get(e);
    const n = pts.length;
    const via = e.via || [];
    // Sides facing each other suit a straight line; use them when it is clear.
    let [sa, sb] = [sideOf(pts[0], pts[1]), sideOf(pts[n - 1], pts[n - 2])];
    const facing = !via.length && facingSides(a, b, horizontal);
    if (facing) {
      const ends2 = [{ box: a, side: e.fromSide || facing[0], pos: 0.5 }, { box: b, side: e.toSide || facing[1], pos: 0.5 }];
      const leg = shortestWithin(portPoint(ends2[0]), portPoint(ends2[1]), boxes, a, b, 0);
      if (leg && leg.length === 2) [sa, sb] = facing;
    }
    sa = e.fromSide || sa;
    sb = e.toSide || sb;
    const towardA = via.length ? { cx: via[0][0], cy: via[0][1] } : b;
    const towardB = via.length ? { cx: via[via.length - 1][0], cy: via[via.length - 1][1] } : a;
    const p = { e, a, b, ends: [] };
    plan.set(e, p);
    for (const [box, side, pos, other, k] of [[a, sa, e.fromPos, towardA, 0], [b, sb, e.toPos, towardB, 1]]) {
      const end = { box, side, pos: typeof pos === 'number' ? pos : null, other };
      p.ends[k] = end;
      if (end.pos !== null) continue;
      const key = `${box.id}\u0000${side}`;
      if (!bySide.has(key)) bySide.set(key, []);
      bySide.get(key).push(end);
    }
  }
  for (const list of bySide.values()) {
    const { box, side } = list[0];
    const vertical = side === 'left' || side === 'right';
    const len = vertical ? box.h : box.w;
    // Order by direction to the other end, so neighbors' lines never swap over.
    const out = side === 'right' || side === 'bottom' ? 1 : -1;
    const ang = (o) => (vertical ? Math.atan2(o.cy - box.cy, out * (o.cx - box.cx) + box.w / 2) : Math.atan2(o.cx - box.cx, out * (o.cy - box.cy) + box.h / 2));
    list.sort((x, y) => ang(x.other) - ang(y.other));
    const n = list.length;
    const gap = n > 1 ? Math.min(PORT_GAP, (len * 0.7) / (n - 1)) : 0;
    list.forEach((end, i) => { end.pos = 0.5 + ((i - (n - 1) / 2) * gap) / len; });
  }

  // ---- route: straight if clear, else the shortest way round ----------------------
  for (const p of plan.values()) {
    const s = portPoint(p.ends[0]), t = portPoint(p.ends[1]);
    const stops = [s, ...(p.e.via || []), t];
    const pts = [s];
    for (let i = 0; i < stops.length - 1; i++) {
      const leg = shortest(stops[i], stops[i + 1], boxes, p.a, p.b);
      if (!leg) return false;
      pts.push(...leg.slice(1));
    }
    const clean = simplify(pts);
    clean[0] = onOutline(p.a, clean[0], clean[1]);
    clean[clean.length - 1] = onOutline(p.b, clean[clean.length - 1], clean[clean.length - 2]);
    polyline(p.e, clean, CORNER);
  }
  return true;
}

/** Sides of a and b that face each other, along the board's direction when the boxes are clear that way. */
function facingSides(a, b, horizontal) {
  const dx = b.cx - a.cx, dy = b.cy - a.cy;
  const gapX = Math.abs(dx) - (a.w + b.w) / 2, gapY = Math.abs(dy) - (a.h + b.h) / 2;
  if (gapX <= 0 && gapY <= 0) return null;
  const useX = horizontal ? gapX > 0 && gapX * 2 >= gapY : !(gapY > 0 && gapY * 2 >= gapX);
  return useX ? (dx > 0 ? ['right', 'left'] : ['left', 'right']) : (dy > 0 ? ['bottom', 'top'] : ['top', 'bottom']);
}

function portPoint({ box, side, pos }) {
  const x0 = box.cx - box.w / 2, y0 = box.cy - box.h / 2;
  if (side === 'left' || side === 'right') return [side === 'left' ? x0 : x0 + box.w, y0 + pos * box.h];
  return [x0 + pos * box.w, side === 'top' ? y0 : y0 + box.h];
}

const rect = (n, m) => ({ x0: n.cx - n.w / 2 - m, x1: n.cx + n.w / 2 + m, y0: n.cy - n.h / 2 - m, y1: n.cy + n.h / 2 + m });
const within = (r, p) => p[0] > r.x0 + 0.5 && p[0] < r.x1 - 0.5 && p[1] > r.y0 + 0.5 && p[1] < r.y1 - 0.5;

/** Does segment p-q pass through the inside of rectangle r? (Liang–Barsky) */
function cuts(p, q, r) {
  let t0 = 0, t1 = 1;
  const dx = q[0] - p[0], dy = q[1] - p[1];
  const x0 = r.x0 + 0.5, x1 = r.x1 - 0.5, y0 = r.y0 + 0.5, y1 = r.y1 - 0.5;
  for (const [pp, qq] of [[-dx, p[0] - x0], [dx, x1 - p[0]], [-dy, p[1] - y0], [dy, y1 - p[1]]]) {
    if (pp === 0) { if (qq <= 0) return false; continue; }
    const t = qq / pp;
    if (pp < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
    else { if (t < t0) return false; if (t < t1) t1 = t; }
  }
  return t1 - t0 > 1e-6;
}

/**
 * Shortest path from s to t that keeps BUFFER clear of every box (a line's own
 * end boxes only need not be crossed). Corners cost a little extra, so of two
 * near-equal paths the straighter wins.
 */
function shortest(s, t, boxes, a, b) {
  for (const pad of [150, 500, Infinity]) {
    const path = shortestWithin(s, t, boxes, a, b, pad);
    if (path) return path;
  }
  return null;
}

/** shortest() among the boxes within `pad` of the two points' bounding box. */
function shortestWithin(s, t, boxes, a, b, pad) {
  const area = { x0: Math.min(s[0], t[0]) - pad, x1: Math.max(s[0], t[0]) + pad, y0: Math.min(s[1], t[1]) - pad, y1: Math.max(s[1], t[1]) + pad };
  const obstacles = [];
  for (const n of boxes) {
    if (n.cx + n.w / 2 < area.x0 || n.cx - n.w / 2 > area.x1 || n.cy + n.h / 2 < area.y0 || n.cy - n.h / 2 > area.y1) continue;
    if (n === a || n === b) { obstacles.push(rect(n, 0)); continue; }
    let r = rect(n, BUFFER);
    if (within(r, s) || within(r, t)) r = rect(n, 0);
    if (within(r, s) || within(r, t)) continue;
    obstacles.push(r);
  }
  // A group end: its members may hold the end point; never block on them.
  const clear = (p, q) => !obstacles.some((r) => cuts(p, q, r));
  if (clear(s, t)) return [s, t];
  // Waypoints: corners of the boxes (pushed out a hair so lines pass outside).
  const pts = [s, t];
  for (const r of obstacles) {
    for (const p of [[r.x0 - 1, r.y0 - 1], [r.x1 + 1, r.y0 - 1], [r.x0 - 1, r.y1 + 1], [r.x1 + 1, r.y1 + 1]]) {
      const inArea = p[0] >= area.x0 && p[0] <= area.x1 && p[1] >= area.y0 && p[1] <= area.y1;
      if (inArea && !obstacles.some((o) => within(o, p))) pts.push(p);
    }
  }
  const n = pts.length;
  const dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n);
  dist[0] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < n; i++) if (!done[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0 || u === 1) break;
    done[u] = 1;
    for (let v = 0; v < n; v++) {
      if (done[v] || v === u) continue;
      const d = dist[u] + Math.hypot(pts[v][0] - pts[u][0], pts[v][1] - pts[u][1]) + (v === 1 ? 0 : 20);
      if (d < dist[v] && clear(pts[u], pts[v])) { dist[v] = d; prev[v] = u; }
    }
  }
  if (prev[1] < 0) return null;
  const path = [];
  for (let i = 1; i >= 0; i = prev[i]) { path.push(pts[i]); if (i === 0) break; }
  return path.reverse();
}
