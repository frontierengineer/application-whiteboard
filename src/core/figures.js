// Figure nodes: a node whose body is a drawing rather than a label.
//
//   sketch: "draw" is a list of shapes in the box's own 0–100 coordinates
//           (x across, y down), so the drawing moves and scales with the box.
//   chart:  "chart" is a Vega-Lite spec with inline data, rendered to SVG.
//
// Sketches render synchronously. Charts render asynchronously through an
// engine that is plugged in (setChartEngine), and are cached: call
// prepareCharts(lay) before renderSVG when the output must include every chart.

import { color, INK } from './schema.js';
import { say } from './words.js';

export const SKETCH_SHAPES = ['line', 'curve', 'rect', 'dot', 'text'];
const DASH = { true: '6 4', dashed: '6 4', dotted: '1.5 3.5' };

// ---------------------------------------------------------------------------
// sketch

/** SVG for a sketch's shapes inside the box area {x, y, w, h}. */
export function drawSketch(draw, area) {
  if (!Array.isArray(draw)) return '';
  const X = (v) => r1(area.x + (num(v) / 100) * area.w);
  const Y = (v) => r1(area.y + (num(v) / 100) * area.h);
  const P = (p) => [X(p?.[0]), Y(p?.[1])];
  const out = [];
  for (const s of draw) {
    if (!s || typeof s !== 'object') continue;
    const stroke = color(s.color, 'stroke') ?? INK;
    const width = num(s.width, 1.5);
    const dash = DASH[String(s.dash)] ? ` stroke-dasharray="${DASH[String(s.dash)]}"` : '';
    if (Array.isArray(s.line) || Array.isArray(s.curve)) {
      const pts = (s.line ?? s.curve).filter(Array.isArray).map(P);
      if (pts.length < 2) continue;
      const d = s.curve ? smooth(pts) : 'M' + pts.map(f).join(' L');
      out.push(`<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}"${dash} stroke-linecap="round" stroke-linejoin="round"/>`);
      const arrow = s.arrow === true ? 'end' : s.arrow;
      if (arrow === 'end' || arrow === 'both') out.push(head(pts[pts.length - 1], pts[pts.length - 2], stroke, width));
      if (arrow === 'start' || arrow === 'both') out.push(head(pts[0], pts[1], stroke, width));
    } else if (Array.isArray(s.rect)) {
      const [x, y, w, h] = s.rect;
      const fill = color(s.fill, 'fill') ?? 'none';
      out.push(`<rect x="${X(x)}" y="${Y(y)}" width="${r1((num(w) / 100) * area.w)}" height="${r1((num(h) / 100) * area.h)}" rx="${num(s.radius, 0)}" fill="${fill}" stroke="${s.color === 'none' ? 'none' : stroke}" stroke-width="${width}"${dash}/>`);
    } else if (Array.isArray(s.dot)) {
      const [x, y] = P(s.dot);
      const fill = s.hollow ? '#ffffff' : color(s.fill ?? s.color, 'stroke') ?? INK;
      out.push(`<circle cx="${x}" cy="${y}" r="${num(s.r, 3.5)}" fill="${fill}" stroke="${stroke}" stroke-width="1.2"/>`);
    } else if (typeof s.text === 'string' || typeof s.text === 'number') {
      const [x, y] = P(s.at);
      const size = num(s.size, 12);
      const anchor = ['start', 'middle', 'end'].includes(s.anchor) ? s.anchor : 'middle';
      const fill = color(s.color, 'text') ?? INK;
      const weight = s.bold ? ' font-weight="bold"' : '';
      String(s.text).split('\n').forEach((l, i) => {
        out.push(`<text x="${x}" y="${r1(y + size * 0.35 + i * size * 1.25)}" text-anchor="${anchor}" font-size="${size}"${weight} fill="${fill}">${esc(l)}</text>`);
      });
    }
  }
  return out.join('');
}

/** Problems with a sketch's "draw" list, as strings. */
export function checkSketch(draw) {
  if (!Array.isArray(draw)) return [say('issue.draw')];
  const issues = [];
  draw.forEach((s, i) => {
    const at = `draw[${i}]`;
    if (!s || typeof s !== 'object' || Array.isArray(s)) { issues.push(say('issue.draw_object', { at })); return; }
    const kinds = SKETCH_SHAPES.filter((k) => k in s);
    if (kinds.length !== 1) { issues.push(say('issue.draw_kind', { at, names: SKETCH_SHAPES.join(', ') })); return; }
    const k = kinds[0];
    const isPt = (p) => Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === 'number');
    if ((k === 'line' || k === 'curve') && !(Array.isArray(s[k]) && s[k].length >= 2 && s[k].every(isPt))) issues.push(say('issue.draw_points', { at, shape: k }));
    if (k === 'rect' && !(Array.isArray(s.rect) && s.rect.length === 4 && s.rect.every((v) => typeof v === 'number'))) issues.push(say('issue.draw_rect', { at }));
    if (k === 'dot' && !isPt(s.dot)) issues.push(say('issue.draw_dot', { at }));
    if (k === 'text' && !isPt(s.at)) issues.push(say('issue.draw_text', { at }));
  });
  return issues;
}

// Catmull-Rom through the points, as cubic Béziers.
function smooth(p) {
  let d = `M${f(p[0])}`;
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[i - 1] ?? p[i], p1 = p[i], p2 = p[i + 1], p3 = p[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${f(c1)} ${f(c2)} ${f(p2)}`;
  }
  return d;
}

function head(tip, from, fill, width) {
  const dx = tip[0] - from[0], dy = tip[1] - from[1];
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len;
  const L = 7 + width * 1.5, W = 3.5 + width;
  const bx = tip[0] - ux * L, by = tip[1] - uy * L;
  return `<path d="M${f(tip)} L${f([bx - uy * W, by + ux * W])} L${f([bx + uy * W, by - ux * W])} Z" fill="${fill}"/>`;
}

// ---------------------------------------------------------------------------
// charts

let engine = null;
const cache = new Map(); // key -> { svg } | { error } | { pending: Promise }
const MAX_CACHE = 200;

/** Plug in the function that turns (spec, width, height) into an SVG string. */
export function setChartEngine(fn) { engine = fn; }

const keyOf = (spec, w, h) => JSON.stringify([spec, Math.round(w), Math.round(h)]);

/** The cached render for a chart: { svg } | { error } | { pending } | null. */
export function chartResult(spec, w, h) {
  return cache.get(keyOf(spec, w, h)) ?? null;
}

/** Render every chart in a layout that is not cached yet. Resolves to true if any were rendered. */
export async function prepareCharts(lay) {
  const jobs = [];
  for (const n of lay.nodes) {
    if (n.figure?.kind !== 'chart' || !n.figure.chart) continue;
    const { w, h } = n.figure.area;
    const k = keyOf(n.figure.chart, w, h);
    const hit = cache.get(k);
    if (hit?.pending) { jobs.push(hit.pending); continue; }
    if (hit) continue;
    if (!engine) { cache.set(k, { error: say('drawn.chart_none') }); continue; }
    const pending = Promise.resolve()
      .then(() => engine(n.figure.chart, w, h))
      .then((svg) => cache.set(k, { svg: embeddable(svg) }), (e) => cache.set(k, { error: String(e?.message || e) }));
    cache.set(k, { pending });
    jobs.push(pending);
    while (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value);
  }
  await Promise.all(jobs);
  return jobs.length > 0;
}

/** Inner markup of a rendered chart, without its root <svg>, links, scripts or handlers. */
function embeddable(svg) {
  return String(svg)
    .replace(/^[\s\S]*?<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<\/?a\b[^>]*>/gi, '')
    .replace(/<image\b[^>]*\/?>/gi, '')
    .replace(/\s(?:xlink:)?href\s*=\s*"[^"]*"/gi, '')
    .replace(/\son\w+\s*=\s*"[^"]*"/gi, '');
}

// A chart's own text and rules are drawn in the board's colours, which the
// editor shows through the Design System's, unless its config says otherwise.
const RULE = '#d1d5db';
function styled(config) {
  const text = { labelColor: INK, titleColor: INK };
  return {
    font: 'Arial',
    ...config,
    axis: { ...text, domainColor: RULE, tickColor: RULE, gridColor: RULE, ...config.axis },
    legend: { ...text, ...config.legend },
    header: { ...text, ...config.header },
    title: { color: INK, subtitleColor: INK, ...config.title },
    text: { color: INK, ...config.text },
    view: { stroke: RULE, ...config.view },
  };
}

/**
 * A chart engine built on Vega + Vega-Lite. Expressions run in the AST
 * interpreter (no generated code), and specs cannot load external data.
 */
export function makeVegaEngine(vega, vegaLite, interpreter) {
  return async (spec, width, height) => {
    if (!spec || typeof spec !== 'object' || Array.isArray(spec)) throw new Error(say('issue.chart'));
    if (/"url"\s*:/.test(JSON.stringify(spec))) throw new Error(say('issue.chart_url'));
    const s = { ...spec, width: Math.max(20, Math.floor(width)), height: Math.max(20, Math.floor(height)) };
    delete s.$schema;
    s.autosize = { type: 'fit', contains: 'padding' };
    s.background = null;
    s.config = styled(spec.config || {});
    const vg = vegaLite.compile(s).spec;
    const loader = vega.loader();
    loader.load = async () => { throw new Error(say('issue.chart_url')); };
    loader.sanitize = async () => { throw new Error(say('issue.chart_url')); };
    const view = new vega.View(vega.parse(vg, null, { ast: true }), { renderer: 'none', loader, expr: interpreter });
    try {
      return await view.toSVG();
    } finally {
      view.finalize();
    }
  };
}

// ---------------------------------------------------------------------------

const num = (v, d = 0) => (typeof v === 'number' && isFinite(v) ? v : d);
const r1 = (v) => Math.round(v * 10) / 10;
const f = (p) => `${r1(p[0])},${r1(p[1])}`;
function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
