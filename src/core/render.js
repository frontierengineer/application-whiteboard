// Render a layout to SVG markup. Pure string output: works in Node and browsers.

import { FONT, textWidth } from './measure.js';
import { LABEL_SIZE, LABEL_LH, SUB_SIZE, SUB_LH, EDGE_LABEL_SIZE, EDGE_LABEL_LH } from './layout.js';
import { SHAPES, INK, MUTED, color } from './schema.js';
import { drawSketch, chartResult } from './figures.js';
import { say } from './words.js';

const DASH = { dashed: '7 5', dotted: '1.5 4' };

const MUTED_TEXT = '#6b7280';

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const n1 = (v) => Math.round(v * 10) / 10;

/**
 * Full standalone SVG document.
 * opts: { legend=true, padding=40, background='#ffffff' }
 */
export function renderSVG(lay, opts = {}) {
  const { content, bounds } = renderContent(lay, opts);
  const pad = opts.padding ?? 40;
  const x = n1(bounds.x - pad), y = n1(bounds.y - pad);
  const w = n1(bounds.w + 2 * pad), h = n1(bounds.h + 2 * pad);
  const bg = opts.background ?? '#ffffff';
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" width="${w}" height="${h}" font-family='${FONT}'>`,
    bg !== 'none' ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${bg}"/>` : '',
    content,
    '</svg>',
  ].join('\n');
}

/** SVG content (no <svg> wrapper) plus the bounds it occupies, including the legend. */
export function renderContent(lay, opts = {}) {
  const out = [];
  const b = { ...lay.bounds };
  const interactive = !!opts.interactive;

  // Groups (outermost first).
  for (const g of lay.groups) {
    out.push(`<g class="wb-group" data-kind="group" data-id="${esc(g.id)}">`
      + `<rect x="${n1(g.x)}" y="${n1(g.y)}" width="${n1(g.w)}" height="${n1(g.h)}" rx="12" fill="${g.fill}" stroke="${g.stroke}" stroke-width="1.2" stroke-dasharray="6 4"/>`
      + `<text x="${n1(g.x + 12)}" y="${n1(g.y + 18)}" font-size="13" font-weight="bold" fill="${g.stroke}">${esc(g.label)}</text>`
      + (g.desc ? `<title>${esc(g.desc)}</title>` : '')
      + '</g>');
  }

  // Edges.
  for (const e of lay.edges) {
    const dash = DASH[e.line] ? ` stroke-dasharray="${DASH[e.line]}"` : '';
    const parts = [`<g class="wb-edge" data-kind="edge" data-id="${esc(e.id)}">`];
    if (interactive) parts.push(`<path d="${e.d}" fill="none" stroke="transparent" stroke-width="14" class="wb-hit"/>`);
    parts.push(`<path d="${e.d}" fill="none" stroke="${e.stroke}" stroke-width="${e.width}"${dash} stroke-linecap="round" class="wb-line"/>`);
    if (e.arrow === 'end' || e.arrow === 'both') parts.push(arrowHead(e.end, e.tanEnd, e.stroke, e.width));
    if (e.arrow === 'start' || e.arrow === 'both') parts.push(arrowHead(e.start, e.tanStart, e.stroke, e.width));
    if (e.desc) parts.push(`<title>${esc(e.desc)}</title>`);
    parts.push('</g>');
    out.push(parts.join(''));
  }

  // Nodes.
  for (const n of lay.nodes) out.push(renderNode(n, interactive));

  // Edge labels on top so they are never hidden.
  for (const e of lay.edges) {
    if (!e.lines.length) continue;
    const x = e.lx - e.lw / 2, y = e.ly - e.lh / 2;
    const iconW = e.doc ? 18 : 0;
    const tx = e.lx - iconW / 2;
    const texts = e.lines.map((l, i) => {
      const ty = y + 2 + i * EDGE_LABEL_LH + baseline(EDGE_LABEL_LH, EDGE_LABEL_SIZE);
      return `<text x="${n1(tx)}" y="${n1(ty)}" text-anchor="middle" font-size="${EDGE_LABEL_SIZE}" fill="${e.stroke === INK ? '#374151' : e.stroke}">${esc(l)}</text>`;
    }).join('');
    const icon = e.doc && interactive ? docIcon(e.id, x + e.lw - 16, e.ly - 7) : '';
    out.push(`<g class="wb-edge-label" data-kind="edge" data-id="${esc(e.id)}"><rect x="${n1(x)}" y="${n1(y)}" width="${n1(e.lw)}" height="${n1(e.lh)}" rx="4" fill="#ffffff" fill-opacity="0.92"/>${texts}${icon}</g>`);
  }

  // Discussions: only in the editor (opts.discussions), never in exports.
  if (opts.discussions) {
    for (const d of lay.discussions) {
      out.push(renderDiscussion(d, opts.now ?? Date.now() / 1000));
      b.w = Math.max(b.x + b.w, d.x + d.w) - Math.min(b.x, d.x);
      const y1 = Math.max(b.y + b.h, d.y + d.h);
      b.x = Math.min(b.x, d.x); b.y = Math.min(b.y, d.y); b.h = y1 - b.y;
    }
  }

  // Legend: a card placed at board legendx/legendy (top-left), or below the diagram.
  if (opts.legend !== false && lay.settings.legend !== false) {
    const st = lay.settings;
    const placed = typeof st.legendx === 'number' && typeof st.legendy === 'number';
    const lg = renderLegend(lay, placed ? st.legendx : b.x, placed ? st.legendy : b.y + b.h + 40);
    if (lg) {
      out.push(lg.svg);
      const x1 = Math.max(b.x + b.w, lg.x + lg.w), y1 = Math.max(b.y + b.h, lg.y + lg.h);
      b.x = Math.min(b.x, lg.x); b.y = Math.min(b.y, lg.y);
      b.w = x1 - b.x; b.h = y1 - b.y;
    }
  }

  return { content: out.join('\n'), bounds: b };
}

export function timeAgo(at, now) {
  if (typeof at !== 'number') return '';
  const s = Math.max(0, now - at);
  if (s < 60) return say('drawn.just_now');
  if (s < 3600) return say('drawn.minutes_ago', { count: Math.floor(s / 60) });
  if (s < 86400) return say('drawn.hours_ago', { count: Math.floor(s / 3600) });
  if (s < 86400 * 30) return say('drawn.days_ago', { count: Math.floor(s / 86400) });
  return new Date(at * 1000).toISOString().slice(0, 10);
}

function renderDiscussion(d, now) {
  const p = [`<g class="wb-discussion" data-kind="discussion" data-id="${esc(d.id)}">`];
  // Tail from the card to what it is attached to.
  p.push(`<path d="M${n1(d.x + 14)},${n1(d.y + d.h)} L${n1(d.ax)},${n1(d.ay)}" stroke="#f59e0b" stroke-width="1.2" stroke-dasharray="3 3"/>`);
  p.push(`<circle cx="${n1(d.ax)}" cy="${n1(d.ay)}" r="3" fill="#f59e0b"/>`);
  p.push(`<rect x="${n1(d.x)}" y="${n1(d.y)}" width="${d.w}" height="${n1(d.h)}" rx="8" fill="#fffbeb" stroke="#f59e0b" stroke-width="1.2"/>`);
  const tx = d.x + 10;
  let y = d.y + 10 + 11;
  const who = [d.by, timeAgo(d.at, now)].filter(Boolean).join(' · ');
  p.push(`<text x="${n1(tx)}" y="${n1(y)}" font-size="11" fill="#92400e"><tspan font-weight="bold">💬</tspan> ${esc(who || say('drawn.discussion'))}</text>`);
  y += 4 + 15;
  for (const l of d.lines) {
    p.push(`<text x="${n1(tx)}" y="${n1(y - 3)}" font-size="12" fill="#1f2937">${esc(l)}</text>`);
    y += 15;
  }
  y += 6;
  const replies = d.count === 0 ? '' : d.replies === 1 ? say('drawn.reply') : say('drawn.replies', { count: d.replies });
  if (replies) p.push(`<text x="${n1(tx)}" y="${n1(y)}" font-size="11" font-weight="bold" fill="#b45309">${replies}</text>`);
  p.push('</g>');
  return p.join('');
}

/** Small "has docs" icon (editor only). Clicking it opens the docs panel. */
function docIcon(id, x, y) {
  return `<g class="wb-doc" data-doc="${esc(id)}" transform="translate(${n1(x)},${n1(y)})">`
    + '<rect width="14" height="14" rx="3" fill="#eef2ff" stroke="#6366f1" stroke-width="1"/>'
    + '<path d="M4 4.5h6M4 7h6M4 9.5h4" stroke="#4f46e5" stroke-width="1.2" stroke-linecap="round"/>'
    + `<title>${esc(say('drawn.docs'))}</title></g>`;
}

function baseline(lh, size) {
  return (lh - size) / 2 + size * 0.8;
}

function arrowHead(tip, tan, fill, width) {
  const len = Math.hypot(tan[0], tan[1]) || 1;
  const ux = tan[0] / len, uy = tan[1] / len;
  const L = 9 + width * 1.5, W = 4 + width;
  const bx = tip[0] - ux * L, by = tip[1] - uy * L;
  const p1 = [bx - uy * W, by + ux * W], p2 = [bx + uy * W, by - ux * W];
  return `<polygon points="${n1(tip[0])},${n1(tip[1])} ${n1(p1[0])},${n1(p1[1])} ${n1(p2[0])},${n1(p2[1])}" fill="${fill}"/>`;
}

export function shapeSVG(shape, cx, cy, w, h, fill, stroke, extra = '') {
  const l = cx - w / 2, r = cx + w / 2, t = cy - h / 2, b = cy + h / 2;
  const a = `fill="${fill}" stroke="${stroke}" stroke-width="1.5"${extra}`;
  switch (shape) {
    case 'rect':
      return `<rect x="${n1(l)}" y="${n1(t)}" width="${n1(w)}" height="${n1(h)}" ${a}/>`;
    case 'rounded':
      return `<rect x="${n1(l)}" y="${n1(t)}" width="${n1(w)}" height="${n1(h)}" rx="10" ${a}/>`;
    case 'pill':
      return `<rect x="${n1(l)}" y="${n1(t)}" width="${n1(w)}" height="${n1(h)}" rx="${n1(h / 2)}" ${a}/>`;
    case 'ellipse':
    case 'circle':
      return `<ellipse cx="${n1(cx)}" cy="${n1(cy)}" rx="${n1(w / 2)}" ry="${n1(h / 2)}" ${a}/>`;
    case 'diamond':
      return `<polygon points="${n1(cx)},${n1(t)} ${n1(r)},${n1(cy)} ${n1(cx)},${n1(b)} ${n1(l)},${n1(cy)}" ${a} stroke-linejoin="round"/>`;
    case 'hexagon': {
      const i = Math.min(h * 0.32, w * 0.2);
      return `<polygon points="${n1(l + i)},${n1(t)} ${n1(r - i)},${n1(t)} ${n1(r)},${n1(cy)} ${n1(r - i)},${n1(b)} ${n1(l + i)},${n1(b)} ${n1(l)},${n1(cy)}" ${a} stroke-linejoin="round"/>`;
    }
    case 'cylinder': {
      const rx = w / 2, ry = Math.min(11, h * 0.13);
      return `<path d="M${n1(l)},${n1(t + ry)} L${n1(l)},${n1(b - ry)} A${n1(rx)},${n1(ry)} 0 0 0 ${n1(r)},${n1(b - ry)} L${n1(r)},${n1(t + ry)} A${n1(rx)},${n1(ry)} 0 0 1 ${n1(l)},${n1(t + ry)} Z" ${a}/>`
        + `<ellipse cx="${n1(cx)}" cy="${n1(t + ry)}" rx="${n1(rx)}" ry="${n1(ry)}" ${a}/>`;
    }
    case 'queue': {
      const rx = Math.min(11, w * 0.1), ry = h / 2;
      return `<path d="M${n1(l + rx)},${n1(t)} L${n1(r - rx)},${n1(t)} A${n1(rx)},${n1(ry)} 0 0 1 ${n1(r - rx)},${n1(b)} L${n1(l + rx)},${n1(b)} A${n1(rx)},${n1(ry)} 0 0 1 ${n1(l + rx)},${n1(t)} Z" ${a}/>`
        + `<ellipse cx="${n1(r - rx)}" cy="${n1(cy)}" rx="${n1(rx)}" ry="${n1(ry)}" ${a}/>`;
    }
    case 'document': {
      const wv = Math.min(8, h * 0.1);
      return `<path d="M${n1(l)},${n1(t)} H${n1(r)} V${n1(b - wv)} Q${n1(r - w / 4)},${n1(b - 3 * wv)} ${n1(cx)},${n1(b - wv)} T${n1(l)},${n1(b - wv)} Z" ${a} stroke-linejoin="round"/>`;
    }
    case 'note': {
      const k = 14;
      return `<path d="M${n1(l)},${n1(t)} H${n1(r - k)} L${n1(r)},${n1(t + k)} V${n1(b)} H${n1(l)} Z" ${a} stroke-linejoin="round"/>`
        + `<path d="M${n1(r - k)},${n1(t)} V${n1(t + k)} H${n1(r)}" fill="none" stroke="${stroke}" stroke-width="1.2"/>`;
    }
    case 'text':
    default:
      return `<rect x="${n1(l)}" y="${n1(t)}" width="${n1(w)}" height="${n1(h)}" fill="${fill === 'none' ? 'transparent' : fill}" stroke="${stroke}" stroke-width="1.5"${extra}/>`;
  }
}

function renderNode(n, interactive) {
  const extra = n.dash ? ' stroke-dasharray="6 4"' : '';
  const parts = [`<g class="wb-node" data-kind="node" data-id="${esc(n.id)}">`];
  parts.push(shapeSVG(n.shape, n.cx, n.cy, n.w, n.h, n.fill, n.stroke, extra));
  if (n.figure) {
    parts.push(renderFigure(n, interactive));
  } else {

  let y = n.cy - n.textH / 2;
  if (n.shape === 'cylinder') y += Math.min(11, n.h * 0.13) / 2;
  if (n.shape === 'document') y -= 3;
  const left = n.align === 'left';
  const x = left ? n.cx - n.w / 2 + 14 : n.cx;
  const anchor = left ? 'start' : 'middle';
  const weight = n.bold ? ' font-weight="bold"' : '';
  for (const l of n.lines) {
    parts.push(`<text x="${n1(x)}" y="${n1(y + baseline(LABEL_LH, LABEL_SIZE))}" text-anchor="${anchor}" font-size="${LABEL_SIZE}"${weight} fill="${n.textColor}">${esc(l)}</text>`);
    y += LABEL_LH;
  }
  if (n.subLines.length) {
    y += 4;
    for (const l of n.subLines) {
      parts.push(`<text x="${n1(x)}" y="${n1(y + baseline(SUB_LH, SUB_SIZE))}" text-anchor="${anchor}" font-size="${SUB_SIZE}" fill="${n.subColor}">${esc(l)}</text>`);
      y += SUB_LH;
    }
  }
  }
  if (interactive && n.doc) parts.push(docIcon(n.id, n.cx + n.w / 2 - 18, n.cy + n.h / 2 - 18));
  if (interactive && n.pinned) {
    parts.push(`<circle class="wb-pin" cx="${n1(n.cx + n.w / 2 - 2)}" cy="${n1(n.cy - n.h / 2 + 2)}" r="3.5" fill="#6366f1" stroke="#fff" stroke-width="1"/>`);
  }
  if (n.desc) parts.push(`<title>${esc(n.desc)}</title>`);
  parts.push('</g>');
  return parts.join('');
}

/** A sketch or chart node's title and drawing. */
function renderFigure(n, interactive) {
  const fg = n.figure;
  const x0 = n.cx - n.w / 2, y0 = n.cy - n.h / 2;
  const parts = [];
  let y = y0 + fg.pad;
  for (const l of n.lines) {
    parts.push(`<text x="${n1(x0 + fg.pad)}" y="${n1(y + baseline(fg.titleLH, fg.title))}" font-size="${fg.title}" font-weight="bold" fill="${n.textColor}">${esc(l)}</text>`);
    y += fg.titleLH;
  }
  const area = { x: x0 + fg.pad, y: y0 + fg.pad + fg.headH, w: fg.area.w, h: fg.area.h };
  const note = (msg) => `<text x="${n1(area.x + area.w / 2)}" y="${n1(area.y + area.h / 2)}" text-anchor="middle" font-size="12" fill="${MUTED_TEXT}">${esc(msg)}</text>`;
  if (fg.kind === 'sketch') {
    if (Array.isArray(fg.draw) && fg.draw.length) parts.push(`<g class="wb-sketch">${drawSketch(fg.draw, area)}</g>`);
    else if (interactive) parts.push(note(say('drawn.sketch_empty')));
  } else {
    const res = fg.chart ? chartResult(fg.chart, area.w, area.h) : null;
    if (res?.svg) parts.push(`<g class="wb-chart" transform="translate(${n1(area.x)},${n1(area.y)})">${res.svg}</g>`);
    else if (!fg.chart) { if (interactive) parts.push(note(say('drawn.chart_empty'))); }
    else if (res?.error) parts.push(note(say('drawn.chart_failed', { problem: res.error.slice(0, 80) })));
    else parts.push(note(say('drawn.chart_drawing')));
  }
  return parts.join('');
}

/** Legend of the board-defined types actually used. */
export function legendItems(lay) {
  const used = new Set(lay.nodes.map((n) => n.type));
  const usedEdges = new Set(lay.edges.map((e) => e.type));
  const items = [];
  for (const [name, d] of Object.entries(lay.nodeDefs)) {
    if (used.has(name) && !d.builtin) items.push({ kind: 'node', name, def: d });
  }
  for (const [name, d] of Object.entries(lay.edgeDefs)) {
    if (usedEdges.has(name) && !d.builtin) items.push({ kind: 'edge', name, def: d });
  }
  return items;
}

function renderLegend(lay, x, y) {
  const items = legendItems(lay);
  if (!items.length) return null;
  const rowH = 30, sw = 40, sh = 22, pad = 14;
  let maxW = 80;
  for (const it of items) {
    const tw = textWidth(it.name, 13, true) + (it.def.desc ? textWidth(` — ${it.def.desc}`, 13) : 0);
    maxW = Math.max(maxW, sw + 12 + tw + 4);
  }
  const w = maxW + 2 * pad;
  const h = pad + 16 + items.length * rowH + pad - 6;
  const parts = [`<g class="wb-legend" data-kind="legend" data-id="legend">`];
  parts.push(`<rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}" rx="10" fill="#ffffff" stroke="#e5e7eb" stroke-width="1"/>`);
  parts.push(`<text x="${n1(x + pad)}" y="${n1(y + pad + 10)}" font-size="11" font-weight="bold" letter-spacing="0.6" fill="${MUTED}">${esc(say('drawn.legend'))}</text>`);
  let cy = y + pad + 16 + rowH / 2;
  const lx = x + pad;
  for (const it of items) {
    const d = it.def;
    if (it.kind === 'node') {
      const shape = SHAPES[d.shape] ? d.shape : 'rounded';
      const fill = color(d.fill ?? d.color, 'fill') ?? (shape === 'text' ? 'none' : '#ffffff');
      const stroke = color(d.stroke ?? d.color, 'stroke') ?? (shape === 'text' ? 'none' : INK);
      const s = shape === 'circle' ? sh : null;
      parts.push(shapeSVG(shape === 'text' ? 'rect' : shape, lx + sw / 2, cy, s ?? sw, s ?? sh, fill, shape === 'text' ? '#d1d5db' : stroke, d.dash ? ' stroke-dasharray="4 3"' : ''));
    } else {
      const stroke = color(d.color, 'stroke') ?? INK;
      const dash = DASH[d.line] ? ` stroke-dasharray="${DASH[d.line]}"` : '';
      parts.push(`<path d="M${n1(lx)},${n1(cy)} L${n1(lx + sw - 4)},${n1(cy)}" stroke="${stroke}" stroke-width="${d.width ?? 1.5}"${dash}/>`);
      if ((d.arrow ?? 'end') !== 'none') parts.push(arrowHead([lx + sw, cy], [1, 0], stroke, d.width ?? 1.5));
    }
    parts.push(`<text x="${n1(lx + sw + 12)}" y="${n1(cy + 4.5)}" font-size="13" fill="${INK}"><tspan font-weight="bold">${esc(it.name)}</tspan>${d.desc ? `<tspan fill="${MUTED}"> — ${esc(d.desc)}</tspan>` : ''}</text>`);
    cy += rowH;
  }
  parts.push('</g>');
  return { svg: parts.join(''), x, y, w, h };
}
