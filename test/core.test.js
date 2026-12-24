import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Board } from '../src/core/doc.js';
import { validate } from '../src/core/schema.js';
import { layout } from '../src/core/layout.js';
import { setRouter } from '../src/core/route.js';
import { installAvoid } from '../src/core/avoid.js';
import { makeVegaEngine, prepareCharts, setChartEngine } from '../src/core/figures.js';
import { AvoidLib } from 'libavoid-js';
import { renderSVG } from '../src/core/render.js';

await AvoidLib.load();
installAvoid(AvoidLib.getInstance());

const SAMPLE = `{"board":"T","direction":"LR"}
// a comment
{"def":"service", "shape":"rect"}
{"node":"a","type":"service"}
{"node":"b"}
{"edge":"a-b","from":"a","to":"b"}
`;

test('round-trips byte-for-byte, keeping comments and spacing', () => {
  assert.equal(Board.parse(SAMPLE).serialize(), SAMPLE);
});

test('only edited lines are rewritten', () => {
  const b = Board.parse(SAMPLE);
  b.update(b.find('node', 'b'), { label: 'Bee' });
  const lines = b.serialize().split('\n');
  assert.equal(lines[2], '{"def":"service", "shape":"rect"}');
  assert.equal(lines[4], '{"node":"b","label":"Bee"}');
});

test('add places records next to their kind', () => {
  const b = Board.parse(SAMPLE);
  b.add({ node: 'c' });
  b.add({ def: 'store' });
  const kinds = b.records.map((r) => r.kind);
  assert.deepEqual(kinds, ['board', 'remark', 'def', 'def', 'node', 'node', 'node', 'edge']);
});

test('removing a node removes its edges; rename updates references', () => {
  const b = Board.parse(SAMPLE);
  b.rename(b.find('node', 'a'), 'alpha');
  assert.equal(b.find('edge', 'a-b').data.from, 'alpha');
  b.remove(b.find('node', 'alpha'));
  assert.equal(b.edges.length, 0);
});

test('validate catches the common mistakes', () => {
  const b = Board.parse(`{"node":"a","type":"nope","lable":"x"}
{"node":"a"}
{"edge":"e","from":"a","to":"zz"}
{"node":"c","x":1}
not json
`);
  const msgs = validate(b).map((i) => `${i.level}:${i.msg}`);
  assert.ok(msgs.some((m) => m.includes('unknown node type "nope"')));
  assert.ok(msgs.some((m) => m.startsWith('warn:unknown field "lable"')));
  assert.ok(msgs.some((m) => m.includes('duplicate id "a"')));
  assert.ok(msgs.some((m) => m.includes('unknown node or group "zz"')));
  assert.ok(msgs.some((m) => m.includes('x and y must be given together')));
  assert.ok(msgs.some((m) => m.includes('invalid JSON')));
});

test('nodes take their type size and grow to fit text', () => {
  const b = Board.parse(`{"def":"svc","shape":"rect","w":120,"h":50}
{"node":"short","type":"svc","label":"API"}
{"node":"long","type":"svc","label":"A considerably longer label that has to wrap onto several lines"}
`);
  const lay = layout(b);
  const s = lay.nodes.find((n) => n.id === 'short');
  const l = lay.nodes.find((n) => n.id === 'long');
  assert.equal(s.w, 120);
  assert.equal(s.h, 50);
  assert.ok(l.w > 120 && l.w <= 260);
  assert.ok(l.lines.length >= 2);
  assert.ok(l.h > 50);
});

test('pinned nodes stay put; leaves follow; overlaps are resolved', () => {
  const free = layout(Board.parse(`{"node":"a"}\n{"node":"b"}\n{"node":"c"}\n{"edge":"ab","from":"a","to":"b"}\n{"edge":"bc","from":"b","to":"c"}\n`));
  const pos = Object.fromEntries(free.nodes.map((n) => [n.id, [n.cx, n.cy]]));

  // Pin "c" 500px lower. "b" has one pinned and one unpinned neighbor, so it barely moves.
  const b = Board.parse(`{"node":"a"}\n{"node":"b"}\n{"node":"c","x":${pos.c[0]},"y":${pos.c[1] + 500}}\n{"edge":"ab","from":"a","to":"b"}\n{"edge":"bc","from":"b","to":"c"}\n`);
  const lay = layout(b);
  const get = (id) => lay.nodes.find((n) => n.id === id);
  assert.deepEqual([get('c').cx, get('c').cy], [pos.c[0], pos.c[1] + 500]);
  assert.ok(Math.abs(get('b').cy - pos.b[1]) < 200);
  assert.equal(get('a').cy, pos.a[1]);

  // A leaf hanging off a pinned node follows it fully.
  const leaf = layout(Board.parse(`{"node":"hub","x":1000,"y":1000}\n{"node":"leaf"}\n{"edge":"e","from":"hub","to":"leaf"}\n`));
  const hub = leaf.nodes.find((n) => n.id === 'hub');
  const lf = leaf.nodes.find((n) => n.id === 'leaf');
  assert.ok(Math.abs(lf.cy - hub.cy) < 1 && lf.cx > hub.cx && lf.cx - hub.cx < 400);

  // An unpinned node never overlaps a pinned one.
  const ov = layout(Board.parse(`{"node":"p","x":0,"y":0}\n{"node":"q","x":0,"y":0}\n{"node":"r"}\n`));
  const r = ov.nodes.find((n) => n.id === 'r');
  const p = ov.nodes.find((n) => n.id === 'p');
  assert.ok(Math.abs(r.cx - p.cx) >= (r.w + p.w) / 2 || Math.abs(r.cy - p.cy) >= (r.h + p.h) / 2);
});

test('renders valid-looking SVG with legend for used types', () => {
  const svg = renderSVG(layout(Board.parse(SAMPLE.replace('"shape":"rect"}', '"shape":"rect","desc":"Stateless"}'))));
  assert.match(svg, /^<svg /);
  assert.match(svg, /LEGEND/);
  assert.match(svg, /Stateless/);
  assert.match(svg, /data-id="a-b"/);
});

test('discussions: comments are their own lines, ordered by time, resolved together', () => {
  const b = Board.parse(SAMPLE);
  b.add({ discussion: 'd-a', on: 'a' });
  b.add({ comment: 'c-200', on: 'd-a', by: 'sam', at: 200, text: 'Second thought' });
  b.add({ comment: 'c-100', on: 'd-a', by: 'agent', at: 100, text: 'First thought' });
  b.add({ discussion: 'd-a-b', on: 'a-b' });
  b.add({ comment: 'c-300', on: 'd-a-b', by: 'sam', at: 300, text: 'About the edge' });
  // Each comment is a line after the discussions, pointing at its discussion.
  assert.match(b.serialize().trim().split('\n').at(-1), /^\{"comment":".*","on":"d-a-b"/);
  assert.deepEqual(validate(b), []);
  assert.deepEqual(b.commentsOf('d-a').map((c) => c.data.text), ['First thought', 'Second thought']);
  // Layout gives a card with an excerpt and reply count; exports leave them out.
  const lay = layout(b);
  assert.equal(lay.discussions.find((d) => d.on === 'a').replies, 1);
  assert.doesNotMatch(renderSVG(lay), /wb-discussion/);
  // Resolving deletes the discussion and its comments; deleting a node deletes its discussions.
  assert.equal(b.remove(b.find('discussion', 'd-a')).length, 3);
  b.remove(b.find('node', 'b'));
  assert.equal(b.discussions.length + b.comments.length, 0);
});

test('edges can end at a group box', () => {
  const b = Board.parse([
    '{"group":"pool","label":"Pool"}',
    '{"node":"a","label":"A","in":"pool"}',
    '{"node":"b","label":"B","in":"pool"}',
    '{"node":"r","label":"Router"}',
    '{"edge":"r-pool","from":"r","to":"pool"}',
  ].join('\n'));
  assert.equal(validate(b).filter((i) => i.level === 'error').length, 0);
  const lay = layout(b);
  const e = lay.edges.find((x) => x.id === 'r-pool');
  const g = lay.groups.find((x) => x.id === 'pool');
  assert.ok(e, 'edge is laid out');
  // The edge ends on the group's outline.
  const [tx, ty] = e.end;
  const onX = Math.abs(tx - g.x) < 1 || Math.abs(tx - (g.x + g.w)) < 1;
  const onY = Math.abs(ty - g.y) < 1 || Math.abs(ty - (g.y + g.h)) < 1;
  assert.ok(onX || onY, `end ${e.end} on group box ${JSON.stringify(g)}`);
  b.rename(b.get('pool'), 'workers');
  assert.equal(b.get('r-pool').data.to, 'workers');
  b.remove(b.get('workers'));
  assert.equal(b.get('r-pool'), undefined);
});

test('sketch nodes draw their shapes; bad shapes are reported', () => {
  const b = Board.parse([
    '{"node":"s","type":"sketch","label":"Curve","draw":[{"curve":[[0,100],[50,40],[100,0]],"color":"blue"},{"dot":[50,40]},{"text":"Peak","at":[50,30]},{"line":[[0,0]]}]}',
  ].join('\n'));
  const msgs = validate(b).map((i) => i.msg);
  assert.ok(msgs.some((m) => m.includes('draw[3].line')), msgs.join('\n'));
  const svg = renderSVG(layout(b));
  assert.ok(svg.includes('class="wb-sketch"'));
  assert.ok(svg.includes('>Peak</text>'));
  assert.ok(svg.includes('<circle'));
});

test('chart nodes render Vega-Lite to SVG and refuse external data', async () => {
  const b = Board.parse([
    '{"node":"c","type":"chart","label":"Bars","chart":{"data":{"values":[{"k":"a","v":3},{"k":"b","v":5}]},"mark":"bar","encoding":{"x":{"field":"k","type":"nominal"},"y":{"field":"v","type":"quantitative"}}}}',
    '{"node":"u","type":"chart","label":"Remote","chart":{"data":{"url":"https://example.com/x.json"},"mark":"bar"}}',
  ].join('\n'));
  const [vega, vegaLite, { expressionInterpreter }] = await Promise.all([import('vega'), import('vega-lite'), import('vega-interpreter')]);
  setChartEngine(makeVegaEngine(vega, vegaLite, expressionInterpreter));
  const lay = layout(b);
  await prepareCharts(lay);
  const svg = renderSVG(lay);
  assert.ok(svg.includes('class="wb-chart"'), 'chart is embedded');
  assert.ok(svg.includes('role-mark'), 'vega marks are present');
  assert.equal(svg.split('class="wb-chart"').length, 2, 'the chart that names an address is not drawn');
  assert.doesNotMatch(svg.split('class="wb-chart"')[1], /fill="(?:#000|black)"/, 'its text is in the colours the editor themes');
  assert.ok(!/href=/.test(svg.split('wb-chart')[1] || ''), 'no links inside charts');
});

test('edges route around boxes in the way', () => {
  const b = Board.parse([
    '{"node":"a","label":"A","x":0,"y":0}',
    '{"node":"m","label":"In the way","x":250,"y":0}',
    '{"node":"c","label":"C","x":500,"y":0}',
    '{"edge":"a-c","from":"a","to":"c"}',
    '{"edge":"a-c-elbow","from":"a","to":"c","route":"elbow"}',
  ].join('\n'));
  const lay = layout(b);
  const m = lay.nodes.find((n) => n.id === 'm');
  for (const id of ['a-c', 'a-c-elbow']) {
    const pts = lay.edges.find((e) => e.id === id).bbox;
    for (let i = 1; i < pts.length; i++) {
      const [p, q] = [pts[i - 1], pts[i]];
      for (let k = 0; k <= 10; k++) {
        const x = p[0] + ((q[0] - p[0]) * k) / 10, y = p[1] + ((q[1] - p[1]) * k) / 10;
        assert.ok(!(Math.abs(x - m.cx) < m.w / 2 && Math.abs(y - m.cy) < m.h / 2), `${id} crosses the middle box at ${x},${y}`);
      }
    }
  }
});

test('pinned sides, positions and bend points are honored', () => {
  const b = Board.parse([
    '{"node":"a","label":"A","x":0,"y":0}',
    '{"node":"b","label":"B","x":400,"y":0}',
    '{"edge":"a-b","from":"a","to":"b","fromSide":"bottom","toSide":"top","toPos":0.25,"via":[[200,150]]}',
    '{"edge":"bad","from":"a","to":"b","fromSide":"middle","toPos":2,"via":[1,2]}',
  ].join('\n'));
  const msgs = validate(b).filter((i) => i.id === 'bad').map((i) => i.msg).join('\n');
  assert.match(msgs, /fromSide/); assert.match(msgs, /toPos/); assert.match(msgs, /via/);
  const lay = layout(b);
  const e = lay.edges.find((x) => x.id === 'a-b');
  const A = lay.nodes.find((n) => n.id === 'a'), B = lay.nodes.find((n) => n.id === 'b');
  assert.ok(Math.abs(e.start[1] - (A.cy + A.h / 2)) < 0.5, 'leaves from the bottom');
  assert.ok(Math.abs(e.end[1] - (B.cy - B.h / 2)) < 0.5, 'arrives at the top');
  assert.ok(Math.abs(e.end[0] - (B.cx - B.w / 2 + B.w * 0.25)) < 0.5, 'a quarter of the way along');
  const onSeg = (p, q, [x, y]) => Math.abs((q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0])) < 1
    && x >= Math.min(p[0], q[0]) - 0.5 && x <= Math.max(p[0], q[0]) + 0.5 && y >= Math.min(p[1], q[1]) - 0.5 && y <= Math.max(p[1], q[1]) + 0.5;
  assert.ok(e.bbox.some((p, i) => i > 0 && onSeg(e.bbox[i - 1], p, [200, 150])), 'passes through the bend point');
});

test('lines fanning out leave at different points and do not cross', () => {
  const b = Board.parse([
    '{"board":"Fan","direction":"LR"}',
    '{"node":"gw","label":"Post office","x":0,"y":300}',
    '{"node":"t1","label":"Hill Road","x":220,"y":60}',
    '{"node":"t2","label":"Station Street","x":220,"y":140}',
    '{"node":"t3","label":"Harbour Lane","x":220,"y":220}',
    '{"edge":"gw-t1","from":"gw","to":"t1"}',
    '{"edge":"gw-t2","from":"gw","to":"t2"}',
    '{"edge":"gw-t3","from":"gw","to":"t3"}',
  ].join('\n'));
  const lay = layout(b);
  const gw = lay.nodes.find((n) => n.id === 'gw');
  const edges = ['gw-t1', 'gw-t2', 'gw-t3'].map((id) => lay.edges.find((e) => e.id === id));
  for (const { start: [x, y] } of edges) {
    const onRight = Math.abs(x - (gw.cx + gw.w / 2)) < 0.5, onTop = Math.abs(y - (gw.cy - gw.h / 2)) < 0.5;
    assert.ok(onRight || onTop, 'leaves the side facing the targets');
  }
  assert.equal(new Set(edges.map((e) => `${Math.round(e.start[0])},${Math.round(e.start[1])}`)).size, 3, 'from three different points');
  for (const id of ['t1', 't2', 't3']) {
    const t = lay.nodes.find((n) => n.id === id);
    const e = lay.edges.find((x) => x.to === id);
    assert.ok(Math.abs(e.end[0] - (t.cx - t.w / 2)) < 0.5, `arrives on ${id}'s left side`);
  }
  const cross = (p, q, r, s) => {
    const d = (q[0] - p[0]) * (s[1] - r[1]) - (q[1] - p[1]) * (s[0] - r[0]);
    if (!d) return false;
    const t = ((r[0] - p[0]) * (s[1] - r[1]) - (r[1] - p[1]) * (s[0] - r[0])) / d;
    const u = ((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) / d;
    return t > 0 && t < 1 && u > 0 && u < 1;
  };
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
    const A = edges[i].bbox, B = edges[j].bbox;
    for (let a = 1; a < A.length; a++) for (let k = 1; k < B.length; k++) assert.ok(!cross(A[a - 1], A[a], B[k - 1], B[k]), `${edges[i].id} crosses ${edges[j].id}`);
  }
});

test('the built-in router still routes when libavoid is not loaded', () => {
  setRouter(null);
  try {
    const lay = layout(Board.parse([
      '{"node":"a","label":"A","x":0,"y":0}',
      '{"node":"m","label":"In the way","x":250,"y":0}',
      '{"node":"c","label":"C","x":500,"y":0}',
      '{"edge":"a-c","from":"a","to":"c","route":"elbow"}',
    ].join('\n')));
    const e = lay.edges[0], m = lay.nodes.find((n) => n.id === 'm');
    assert.ok(e.bbox.every(([x, y]) => !(Math.abs(x - m.cx) < m.w / 2 && Math.abs(y - m.cy) < m.h / 2)));
  } finally {
    installAvoid(AvoidLib.getInstance());
  }
});

test('curves with nothing in the way are straight, from separate points', () => {
  const lay = layout(Board.parse([
    '{"node":"kitchen","label":"Kitchen","x":0,"y":0}',
    '{"node":"r1","label":"First table","x":320,"y":-140}',
    '{"node":"r2","label":"Table by the window","x":320,"y":-50}',
    '{"node":"r3","label":"Table on the terrace","x":320,"y":40}',
    '{"edge":"e1","from":"kitchen","to":"r1"}',
    '{"edge":"e2","from":"kitchen","to":"r2"}',
    '{"edge":"e3","from":"kitchen","to":"r3"}',
  ].join('\n')));
  const edges = ['e1', 'e2', 'e3'].map((id) => lay.edges.find((e) => e.id === id));
  for (const e of edges) assert.equal(e.pts.length, 2, `${e.id} is a straight line`);
  assert.ok(edges[0].start[1] < edges[1].start[1] && edges[1].start[1] < edges[2].start[1], 'ordered so they cannot cross');
});
