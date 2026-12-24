// Edge routing.
//
// 1. Sides: each end leaves its box from the side facing the other end (or the
//    nearest bend point), unless the edge pins it (fromSide / toSide).
// 2. Ports: ends sharing a side are spread along it, ordered by where their
//    other end is, so lines fan out instead of meeting at one point. An edge
//    can pin its place on the side (fromPos / toPos, 0–1 from top or left).
// 3. Paths: "curve" keeps its smooth Bézier when that misses every box, and
//    otherwise follows an orthogonal path around them with soft corners.
//    "elbow" always takes the orthogonal path. "straight" is a straight line.
//    Bend points (via) are passed through in order.
//
// Orthogonal paths run A* over a sparse grid made of the box edges (plus a
// margin) near the two ends, with a penalty per bend.

export const SIDE_NAMES = ['left', 'right', 'top', 'bottom'];
const SIDES = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };
const STUB = 18;      // straight run out of a port before the first bend
const MARGIN = 12;    // clearance kept around boxes
const BEND = 40;      // cost of a bend, in px of length
const PORT_GAP = 22;  // spacing of ends sharing a side

// An optional full router (libavoid, see avoid.js); routeEdges falls back to
// the built-in one below when none is set or it fails.
let engine = null;
export function setRouter(fn) { engine = fn; }

/**
 * Route every edge in place: sets d, start, end, tanStart, tanEnd, lx, ly, bbox.
 * ends: Map id -> { cx, cy, w, h, shape, isGroup }. inGroup(nodeId, groupId).
 */
export function routeEdges(edges, ends, direction = 'LR', inGroup = () => false) {
  if (engine) {
    try { if (engine(edges, ends, direction, inGroup)) return; } catch (err) { console.warn('router failed, using fallback:', err.message); }
  }
  const horizontal = direction === 'LR' || direction === 'RL';
  const forward = direction === 'RL' || direction === 'BT' ? -1 : 1;
  const boxes = [...ends.values()].filter((b) => !b.isGroup);

  // ---- sides ---------------------------------------------------------------
  const plans = [];
  for (const e of edges) {
    const a = ends.get(e.from), b = ends.get(e.to);
    if (!a || !b) continue;
    if (a === b) { selfLoop(e, a); continue; }
    const via = e.via || [];
    const plain = e.route === 'straight' && !via.length && !e.fromSide && !e.toSide;
    if (plain) { plans.push({ e, a, b, plain: true }); continue; }
    const aim = (box, other, pt) => (pt ? { cx: pt[0], cy: pt[1], w: 0, h: 0 } : other);
    const sa = e.fromSide || pickSide(a, aim(a, b, via[0]), horizontal, forward);
    const sb = e.toSide || pickSide(b, aim(b, a, via[via.length - 1]), horizontal, -forward);
    plans.push({ e, a, b, sa, sb, via });
  }

  // ---- ports: spread ends that share a side ----------------------------------
  const bySide = new Map();
  for (const p of plans) {
    if (p.plain) continue;
    const otherA = p.via.length ? { cx: p.via[0][0], cy: p.via[0][1] } : p.b;
    const otherB = p.via.length ? { cx: p.via[p.via.length - 1][0], cy: p.via[p.via.length - 1][1] } : p.a;
    for (const [box, side, pos, other, key] of [[p.a, p.sa, p.e.fromPos, otherA, 'pa'], [p.b, p.sb, p.e.toPos, otherB, 'pb']]) {
      if (typeof pos === 'number') { p[key] = port(box, side, (pos - 0.5) * sideLen(box, side)); continue; }
      const k = `${box.id}\u0000${side}`;
      if (!bySide.has(k)) bySide.set(k, []);
      const along = side === 'left' || side === 'right' ? other.cy : other.cx;
      bySide.get(k).push({ p, key, box, side, along });
    }
  }
  for (const list of bySide.values()) {
    list.sort((x, y) => x.along - y.along);
    const n = list.length;
    const len = sideLen(list[0].box, list[0].side);
    const gap = n > 1 ? Math.min(PORT_GAP, (len * 0.8) / (n - 1)) : 0;
    list.forEach((it, i) => { it.p[it.key] = port(it.box, it.side, (i - (n - 1) / 2) * gap); });
    // Curves in a fan turn in order, so they nest instead of crossing: of the
    // lines bending one way, the one nearest that way turns first.
    const axis = list[0].side === 'left' || list[0].side === 'right' ? 1 : 0;
    for (const sign of [-1, 1]) {
      const fan = list.filter((it) => Math.sign(it.along - it.p[it.key][axis]) === sign);
      if (fan.length < 2) continue;
      const q = (it) => it.p[it.key][axis];
      fan.sort((x, y) => -sign * (q(x) - q(y)));
      fan.forEach((it, r) => { it.p[it.key === 'pa' ? 'turnA' : 'turnB'] = 0.45 + (0.55 * r) / (fan.length - 1); });
    }
  }

  // Parallel straight edges between the same pair are offset sideways.
  const pairs = new Map();
  for (const p of plans) {
    if (!p.plain) continue;
    const k = [p.e.from, p.e.to].sort().join('\u0000');
    if (!pairs.has(k)) pairs.set(k, []);
    pairs.get(k).push(p.e);
  }
  for (const list of pairs.values()) list.forEach((e, i) => { e.offset = (i - (list.length - 1) / 2) * 16; });

  // ---- paths -----------------------------------------------------------------
  const orthos = [];
  for (const p of plans) {
    const { e, a, b } = p;
    if (p.plain) { straight(e, a, b); continue; }
    const s = p.pa, t = p.pb;
    const ds = SIDES[p.sa], dt = SIDES[p.sb];
    // Boxes the line must not cross: every node, but for a group end, the
    // group's own box instead of its members.
    const skip = (n) => (a.isGroup && inGroup(n.id, a.id)) || (b.isGroup && inGroup(n.id, b.id));
    const obstacles = boxes.filter((n) => !skip(n));
    if (a.isGroup) obstacles.push(a);
    if (b.isGroup) obstacles.push(b);

    if (e.route === 'straight') { polyline(e, [s, ...p.via, t], 0); continue; }

    if (e.route === 'curve' && p.via.length) { catmull(e, [s, ...p.via, t]); continue; }

    if (e.route === 'curve') {
      const k1 = Math.max(24, ((ds[0] ? Math.abs(t[0] - s[0]) : Math.abs(t[1] - s[1])) / 2) * (p.turnA ?? 1));
      const k2 = Math.max(24, ((dt[0] ? Math.abs(t[0] - s[0]) : Math.abs(t[1] - s[1])) / 2) * (p.turnB ?? 1));
      const c1 = [s[0] + ds[0] * k1, s[1] + ds[1] * k1];
      const c2 = [t[0] + dt[0] * k2, t[1] + dt[1] * k2];
      const others = obstacles.filter((n) => n !== a && n !== b);
      if (!bezierHits(s, c1, c2, t, others)) {
        bezier(e, s, c1, c2, t);
        continue;
      }
    }

    // Orthogonal route, through any bend points.
    orthos.push({ e, pts: simplify(orthoThrough(s, ds, t, dt, p.via, obstacles)), r: e.route === 'curve' ? 26 : 6 });
  }
  nudge(orthos);
  for (const o of orthos) polyline(o.e, o.pts, o.r);
}

// ---------------------------------------------------------------------------
// nudging: lines that share a run are spread into parallel tracks

const TRACK = 8;

function nudge(orthos) {
  const groups = new Map();
  for (const o of orthos) {
    const p = o.pts;
    // Interior runs only: the first and last runs end on a port.
    for (let i = 1; i < p.length - 2; i++) {
      const a = p[i], b = p[i + 1];
      const vert = Math.abs(a[0] - b[0]) < 0.5;
      if (!vert && Math.abs(a[1] - b[1]) >= 0.5) continue;
      const c = vert ? a[0] : a[1];
      const lo = Math.min(vert ? a[1] : a[0], vert ? b[1] : b[0]);
      const hi = Math.max(vert ? a[1] : a[0], vert ? b[1] : b[0]);
      const k = `${vert ? 'v' : 'h'}${Math.round(c)}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push({ o, i, vert, c, lo, hi });
    }
  }
  for (const list of groups.values()) {
    list.sort((x, y) => x.lo - y.lo);
    // Clusters of runs that overlap along their length.
    let cluster = [], end = -Infinity;
    const flush = () => { if (new Set(cluster.map((r) => r.o)).size > 1) spread(cluster); cluster = []; };
    for (const r of list) {
      if (r.lo >= end - 1) { flush(); end = -Infinity; }
      cluster.push(r);
      end = Math.max(end, r.hi);
    }
    flush();
  }
}

/**
 * Offset overlapping runs so they no longer coincide. Runs are ordered by
 * where they turn off at the end where they fan out most, so neighbors peel
 * away without crossing each other.
 */
function spread(runs) {
  const ends = (r) => {
    const p = r.o.pts, a = p[r.i], b = p[r.i + 1];
    const [first, last] = (r.vert ? a[1] <= b[1] : a[0] <= b[0]) ? [[a, p[r.i - 1]], [b, p[r.i + 2]]] : [[b, p[r.i + 2]], [a, p[r.i - 1]]];
    const along = r.vert ? 1 : 0, across = r.vert ? 0 : 1;
    // Turn direction at each end (+1 right/down, -1 left/up) and where it happens.
    const turn = (pt, nb) => Math.sign(nb[across] - pt[across]) || 1;
    return {
      low: { at: first[0][along], dir: turn(first[0], first[1]) },
      high: { at: last[0][along], dir: turn(last[0], last[1]) },
    };
  };
  const info = runs.map((r) => ({ r, ...ends(r) }));
  const range = (k) => Math.max(...info.map((x) => x[k].at)) - Math.min(...info.map((x) => x[k].at));
  const useHigh = range('high') >= range('low');
  // At the far (high) end, the run that turns off first belongs on the side it turns to.
  for (const x of info) x.key = useHigh ? -x.high.dir * x.high.at : x.low.dir * x.low.at;
  info.sort((p, q) => p.key - q.key);
  const n = info.length;
  const gap = Math.min(TRACK, (2 * (MARGIN - 2)) / (n - 1));
  info.forEach((x, k) => {
    const off = (k - (n - 1) / 2) * gap;
    const p = x.r.o.pts, axis = x.r.vert ? 0 : 1;
    p[x.r.i] = [...p[x.r.i]]; p[x.r.i + 1] = [...p[x.r.i + 1]];
    p[x.r.i][axis] += off; p[x.r.i + 1][axis] += off;
  });
}

// ---------------------------------------------------------------------------
// sides and ports

function pickSide(box, other, horizontal, forward) {
  const dx = other.cx - box.cx, dy = other.cy - box.cy;
  const gapX = Math.abs(dx) - (box.w + (other.w || 0)) / 2;
  const gapY = Math.abs(dy) - (box.h + (other.h || 0)) / 2;
  // When the other end lies ahead along the board's direction and the boxes
  // are clear of each other that way, follow the direction (a left-to-right
  // board links right side to left side). Otherwise use the wider gap.
  // `forward` is +1 at the source end and -1 at the target end.
  const ahead = horizontal ? forward * dx > 0 && gapX > 8 : forward * dy > 0 && gapY > 8;
  const useX = horizontal ? ahead || gapX + 20 > gapY : !(ahead || gapY + 20 > gapX);
  return useX ? (dx >= 0 ? 'right' : 'left') : (dy >= 0 ? 'bottom' : 'top');
}

const sideLen = (box, side) => (side === 'left' || side === 'right' ? box.h : box.w);

/** Point on a box's side, `off` px from the side's middle (clamped inside it). */
function port(box, side, off) {
  const [dx, dy] = SIDES[side];
  const half = sideLen(box, side) / 2 - 4;
  const o = Math.max(-half, Math.min(half, off));
  const p = dx ? [box.cx + (dx * box.w) / 2, box.cy + o] : [box.cx + o, box.cy + (dy * box.h) / 2];
  if (box.shape === 'ellipse' || box.shape === 'circle' || box.shape === 'diamond') {
    // Slide onto the outline along the side's normal.
    return dx ? [outlineX(box, p[1], dx), p[1]] : [p[0], outlineY(box, p[0], dy)];
  }
  return p;
}

export function outlineX(box, y, dir) {
  const hw = box.w / 2, hh = box.h / 2, v = Math.min(1, Math.abs(y - box.cy) / hh);
  const u = box.shape === 'diamond' ? 1 - v : Math.sqrt(1 - v * v);
  return box.cx + dir * hw * u;
}
export function outlineY(box, x, dir) {
  const hw = box.w / 2, hh = box.h / 2, v = Math.min(1, Math.abs(x - box.cx) / hw);
  const u = box.shape === 'diamond' ? 1 - v : Math.sqrt(1 - v * v);
  return box.cy + dir * hh * u;
}

/** Point on a box's outline in direction (dx, dy) from its center. */
function boundary(n, dx, dy) {
  if (dx === 0 && dy === 0) return [n.cx, n.cy];
  const hw = n.w / 2, hh = n.h / 2;
  let t;
  if (n.shape === 'ellipse' || n.shape === 'circle') t = 1 / Math.hypot(dx / hw, dy / hh);
  else if (n.shape === 'diamond') t = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh);
  else t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
  return [n.cx + dx * t, n.cy + dy * t];
}

// ---------------------------------------------------------------------------
// path builders

export function selfLoop(e, a) {
  const s = [a.cx + a.w / 4, a.cy - a.h / 2];
  const t = [a.cx + a.w / 2, a.cy - a.h / 4];
  const c1 = [s[0], s[1] - 50];
  const c2 = [t[0] + 50, t[1]];
  e.d = `M${f(s)} C${f(c1)} ${f(c2)} ${f(t)}`;
  e.lx = a.cx + a.w / 2 + 22; e.ly = a.cy - a.h / 2 - 22;
  e.tanStart = [s[0] - c1[0], s[1] - c1[1]];
  e.tanEnd = [t[0] - c2[0], t[1] - c2[1]];
  e.start = s; e.end = t; e.bbox = [s, t, c1, c2];
}

export function straight(e, a, b) {
  const dx = b.cx - a.cx, dy = b.cy - a.cy;
  const len = Math.hypot(dx, dy) || 1;
  const o = e.offset || 0;
  const nx = (-dy / len) * o, ny = (dx / len) * o;
  const s = boundary({ ...a, cx: a.cx + nx, cy: a.cy + ny }, dx, dy);
  const t = boundary({ ...b, cx: b.cx + nx, cy: b.cy + ny }, -dx, -dy);
  polyline(e, [s, t], 0);
}

function bezier(e, s, c1, c2, t) {
  e.d = `M${f(s)} C${f(c1)} ${f(c2)} ${f(t)}`;
  e.lx = (s[0] + 3 * c1[0] + 3 * c2[0] + t[0]) / 8;
  e.ly = (s[1] + 3 * c1[1] + 3 * c2[1] + t[1]) / 8;
  e.tanStart = nonzero([s[0] - c1[0], s[1] - c1[1]], [s[0] - t[0], s[1] - t[1]]);
  e.tanEnd = nonzero([t[0] - c2[0], t[1] - c2[1]], [t[0] - s[0], t[1] - s[1]]);
  e.start = s; e.end = t; e.bbox = [s, t, c1, c2];
}

/** A polyline with rounded corners (radius r; 0 for sharp). */
export function polyline(e, raw, r) {
  const pts = simplify(raw);
  let d = `M${f(pts[0])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i], a = pts[i - 1], b = pts[i + 1];
    const la = dist(a, p), lb = dist(p, b);
    const rr = Math.min(r, la / 2, lb / 2);
    if (rr < 1) { d += ` L${f(p)}`; continue; }
    const p1 = [p[0] + ((a[0] - p[0]) / la) * rr, p[1] + ((a[1] - p[1]) / la) * rr];
    const p2 = [p[0] + ((b[0] - p[0]) / lb) * rr, p[1] + ((b[1] - p[1]) / lb) * rr];
    d += ` L${f(p1)} Q${f(p)} ${f(p2)}`;
  }
  d += ` L${f(pts[pts.length - 1])}`;
  e.d = d;
  e.pts = pts;
  [e.lx, e.ly] = halfway(pts);
  const n = pts.length;
  e.tanStart = [pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]];
  e.tanEnd = [pts[n - 1][0] - pts[n - 2][0], pts[n - 1][1] - pts[n - 2][1]];
  e.start = pts[0]; e.end = pts[n - 1]; e.bbox = pts;
}

/** A smooth curve through the points (Catmull-Rom). */
export function catmull(e, p) {
  let d = `M${f(p[0])}`;
  const ctrl = [];
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[i - 1] ?? p[i], p1 = p[i], p2 = p[i + 1], p3 = p[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    ctrl.push(c1, c2);
    d += ` C${f(c1)} ${f(c2)} ${f(p2)}`;
  }
  e.d = d;
  [e.lx, e.ly] = halfway(p);
  e.tanStart = nonzero([p[0][0] - ctrl[0][0], p[0][1] - ctrl[0][1]], [p[0][0] - p[1][0], p[0][1] - p[1][1]]);
  const n = p.length, cl = ctrl[ctrl.length - 1];
  e.tanEnd = nonzero([p[n - 1][0] - cl[0], p[n - 1][1] - cl[1]], [p[n - 1][0] - p[n - 2][0], p[n - 1][1] - p[n - 2][1]]);
  e.start = p[0]; e.end = p[n - 1]; e.bbox = [...p, ...ctrl];
}

function bezierHits(s, c1, c2, t, boxes) {
  if (!boxes.length) return false;
  for (let i = 1; i < 20; i++) {
    const u = i / 20, v = 1 - u;
    const x = v * v * v * s[0] + 3 * v * v * u * c1[0] + 3 * v * u * u * c2[0] + u * u * u * t[0];
    const y = v * v * v * s[1] + 3 * v * v * u * c1[1] + 3 * v * u * u * c2[1] + u * u * u * t[1];
    for (const b of boxes) {
      if (Math.abs(x - b.cx) < b.w / 2 - 3 && Math.abs(y - b.cy) < b.h / 2 - 3) return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// orthogonal routing

/** Points from port s (leaving along ds) to port t (entering against dt), via the bend points. */
function orthoThrough(s, ds, t, dt, via, obstacles) {
  const s1 = [s[0] + ds[0] * STUB, s[1] + ds[1] * STUB];
  const t1 = [t[0] + dt[0] * STUB, t[1] + dt[1] * STUB];
  const stops = [s1, ...via, t1];
  const out = [s];
  let dir = ds;
  for (let i = 0; i < stops.length - 1; i++) {
    const last = i === stops.length - 2;
    const leg = ortho(stops[i], dir, stops[i + 1], last ? [-dt[0], -dt[1]] : null, obstacles);
    out.push(...leg.slice(0, -1));
    const n = leg.length;
    dir = n > 1 ? unit([leg[n - 1][0] - leg[n - 2][0], leg[n - 1][1] - leg[n - 2][1]]) : dir;
  }
  out.push(t1, t);
  return out;
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Orthogonal path from a to b around the boxes; tries wider areas, then gives up to a plain elbow. */
function ortho(a, aDir, b, bDir, obstacles) {
  for (const pad of [120, 360, 1200]) {
    const p = astar(a, aDir, b, bDir, obstacles, pad);
    if (p) return p;
  }
  const mx = (a[0] + b[0]) / 2;
  return [a, [mx, a[1]], [mx, b[1]], b];
}

function astar(a, aDir, b, bDir, obstacles, pad) {
  const x0 = Math.min(a[0], b[0]) - pad, x1 = Math.max(a[0], b[0]) + pad;
  const y0 = Math.min(a[1], b[1]) - pad, y1 = Math.max(a[1], b[1]) + pad;
  const obs = [];
  for (const o of obstacles) {
    let r = box(o, MARGIN);
    if (r.x1 < x0 || r.x0 > x1 || r.y1 < y0 || r.y0 > y1) continue;
    // Crowded boards: an end inside a box's margin keeps clear of the box itself.
    if (inside(r, a) || inside(r, b)) r = box(o, 1);
    if (inside(r, a) || inside(r, b)) continue;
    obs.push(r);
  }
  const xsSet = new Set([a[0], b[0], (a[0] + b[0]) / 2, x0, x1]);
  const ysSet = new Set([a[1], b[1], (a[1] + b[1]) / 2, y0, y1]);
  for (const r of obs) {
    for (const x of [r.x0, r.x1]) if (x > x0 && x < x1) xsSet.add(x);
    for (const y of [r.y0, r.y1]) if (y > y0 && y < y1) ysSet.add(y);
  }
  // Midlines between neighboring box edges keep lines centered in gaps.
  const xs = withMidlines([...xsSet].sort((p, q) => p - q));
  const ys = withMidlines([...ysSet].sort((p, q) => p - q));
  const W = xs.length, H = ys.length;
  const free = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) free[j * W + i] = obs.some((r) => inside(r, [xs[i], ys[j]])) ? 0 : 1;
  }
  const ia = xs.indexOf(a[0]), ja = ys.indexOf(a[1]);
  const ib = xs.indexOf(b[0]), jb = ys.indexOf(b[1]);
  free[ja * W + ia] = 1; free[jb * W + ib] = 1;
  const dirIndex = (d) => (d ? DIRS.findIndex(([dx, dy]) => dx === Math.sign(d[0]) && dy === Math.sign(d[1])) : -1);
  const startDir = dirIndex(aDir), endDir = dirIndex(bDir);

  const best = new Map();
  const prev = new Map();
  const heap = new Heap();
  const h = (i, j) => Math.abs(xs[i] - b[0]) + Math.abs(ys[j] - b[1]);
  const start = (ja * W + ia) * 5 + (startDir + 1);
  best.set(start, 0);
  heap.push(h(ia, ja), start);
  let goal = -1;
  while (heap.size) {
    const [fcost, key] = heap.pop();
    const g = best.get(key);
    const cell = (key / 5) | 0, d = (key % 5) - 1;
    const i = cell % W, j = (cell / W) | 0;
    if (fcost > g + h(i, j) + 1e-6) continue; // stale heap entry
    if (i === ib && j === jb) { goal = key; break; }
    for (let nd = 0; nd < 4; nd++) {
      const [dx, dy] = DIRS[nd];
      const ni = i + dx, nj = j + dy;
      if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
      if (!free[nj * W + ni]) continue;
      const mid = [(xs[i] + xs[ni]) / 2, (ys[j] + ys[nj]) / 2];
      if (obs.some((r) => inside(r, mid))) continue;
      let cost = g + Math.abs(xs[ni] - xs[i]) + Math.abs(ys[nj] - ys[j]);
      if (d >= 0 && nd !== d) cost += (d ^ 1) === nd ? BEND * 3 : BEND;
      if (ni === ib && nj === jb && endDir >= 0 && nd !== endDir) cost += BEND;
      const nk = (nj * W + ni) * 5 + (nd + 1);
      if (cost < (best.get(nk) ?? Infinity)) {
        best.set(nk, cost);
        prev.set(nk, key);
        heap.push(cost + h(ni, nj), nk);
      }
    }
  }
  if (goal < 0) return null;
  const path = [];
  for (let k = goal; k !== undefined; k = prev.get(k)) {
    const cell = (k / 5) | 0;
    path.push([xs[cell % W], ys[(cell / W) | 0]]);
    if (k === start) break;
  }
  return simplify(path.reverse());
}

function withMidlines(v) {
  const out = [];
  for (let i = 0; i < v.length; i++) {
    out.push(v[i]);
    if (i < v.length - 1 && v[i + 1] - v[i] > 2 * MARGIN) out.push((v[i] + v[i + 1]) / 2);
  }
  return out;
}

const box = (o, m) => ({ x0: o.cx - o.w / 2 - m, x1: o.cx + o.w / 2 + m, y0: o.cy - o.h / 2 - m, y1: o.cy + o.h / 2 + m });
const inside = (r, p) => p[0] > r.x0 + 0.5 && p[0] < r.x1 - 0.5 && p[1] > r.y0 + 0.5 && p[1] < r.y1 - 0.5;

class Heap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(p, v) {
    const a = this.a; a.push([p, v]);
    let i = a.length - 1;
    while (i > 0) { const j = (i - 1) >> 1; if (a[j][0] <= a[i][0]) break; [a[i], a[j]] = [a[j], a[i]]; i = j; }
  }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m], a[i]]; i = m;
      }
    }
    return top;
  }
}

// ---------------------------------------------------------------------------

export function simplify(pts) {
  const out = [];
  for (const p of pts) {
    const q = out[out.length - 1];
    if (q && Math.abs(q[0] - p[0]) < 0.01 && Math.abs(q[1] - p[1]) < 0.01) continue;
    out.push(p);
  }
  for (let i = out.length - 2; i > 0; i--) {
    const a = out[i - 1], p = out[i], b = out[i + 1];
    const cross = (p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]);
    if (Math.abs(cross) < 0.01) out.splice(i, 1);
  }
  return out.length >= 2 ? out : [pts[0], pts[pts.length - 1]];
}

/**
 * Move edge labels off boxes and off each other: each label slides along its
 * own line (middle first, then outwards) to the first free spot.
 */
export function placeLabels(edges, boxes) {
  const placed = [];
  for (const e of edges) {
    if (!e.lines || !e.lines.length || !e.lw) continue;
    const own = new Set([e.from, e.to]);
    const others = boxes.filter((b) => !own.has(b.id) && !b.isGroup);
    const at = (lx, ly) => ({ cx: lx, cy: ly, w: e.lw + 4, h: e.lh + 2 });
    let best = at(e.lx, e.ly);
    if (e.pts && e.pts.length > 1) {
      const free = (r) => !placed.some((q) => overlap(r, q) > 2) && !others.some((b) => overlap(r, b) > 2);
      const spots = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.15, 0.85];
      // On the line first; then just beside it, either side.
      search: for (const side of [0, 1, -1]) {
        for (const u of spots) {
          const [x, y, dx, dy] = along(e.pts, u);
          const ox = side * Math.abs(dy) * (e.lw / 2 + 3), oy = side * Math.abs(dx) * (e.lh / 2 + 3);
          const r = at(x + ox, y + oy);
          if (free(r)) { best = r; break search; }
        }
      }
    }
    e.lx = best.cx; e.ly = best.cy;
    placed.push(best);
  }
}

const overlap = (a, b) => Math.max(0, Math.min(a.cx + a.w / 2, b.cx + b.w / 2) - Math.max(a.cx - a.w / 2, b.cx - b.w / 2))
  * Math.max(0, Math.min(a.cy + a.h / 2, b.cy + b.h / 2) - Math.max(a.cy - a.h / 2, b.cy - b.h / 2));

/** The point a fraction u of the way along a polyline. */
function along(pts, u) {
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += dist(pts[i - 1], pts[i]);
  let want = total * u;
  for (let i = 1; i < pts.length; i++) {
    const l = dist(pts[i - 1], pts[i]);
    if (want <= l && l > 0) {
      const t = want / l, dx = (pts[i][0] - pts[i - 1][0]) / l, dy = (pts[i][1] - pts[i - 1][1]) / l;
      return [pts[i - 1][0] + dx * l * t, pts[i - 1][1] + dy * l * t, dx, dy];
    }
    want -= l;
  }
  return [...pts[pts.length - 1], 1, 0];
}

export function halfway(pts) {
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += dist(pts[i - 1], pts[i]);
  let want = total / 2;
  for (let i = 1; i < pts.length; i++) {
    const l = dist(pts[i - 1], pts[i]);
    if (want <= l && l > 0) {
      const u = want / l;
      return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * u, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * u];
    }
    want -= l;
  }
  return pts[0];
}

const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const unit = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
const nonzero = (v, fallback) => (Math.hypot(v[0], v[1]) > 0.01 ? v : fallback);
const r1 = (v) => Math.round(v * 10) / 10;
const f = (p) => `${r1(p[0])},${r1(p[1])}`;
