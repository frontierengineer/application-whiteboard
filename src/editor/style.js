// The editor's stylesheet, as text: a Frontier Panel has no server to fetch one from.
// Every colour, face, size and corner in it is a --wb-* property, which skin.js
// sets from Frontier's Design System tokens.

export const STYLE = `
* { box-sizing: border-box; }
[hidden] { display: none !important; }
html, body { margin: 0; height: 100%; }
body {
  display: grid; grid-template-rows: 1fr auto; height: 100vh;
  font: var(--wb-fs-m)/1.4 var(--wb-font); color: var(--wb-text-strong); background: var(--wb-background);
}
button:where(:not([data-variant])) {
  font: inherit; border: 1px solid transparent; background: none; border-radius: var(--wb-radius); padding: 4px 8px; cursor: pointer; color: inherit; white-space: nowrap;
  display: inline-block; height: auto; justify-content: normal; gap: normal;
}
button:where(:not([data-variant])):hover { background: var(--wb-hover); }
button:where(:not([data-variant])):disabled { opacity: 0.35; cursor: default; background: none; }
.icon { display: block; }
.icon-btn { width: var(--wb-control); height: var(--wb-control); padding: 0; display: inline-flex; align-items: center; justify-content: center; color: var(--wb-text); }
.icon-btn.on { background: var(--wb-accent-soft); color: var(--wb-accent-text); }
.text-btn:where(:not([data-variant])) { height: var(--wb-control); font-weight: 600; font-size: var(--wb-fs-s); color: var(--wb-text); }

main { display: flex; min-height: 0; }
main > aside, #types { flex: none; }

/* ---- left type menu ---- */
#types { width: 176px; border-right: 1px solid var(--wb-border); background: var(--wb-surface-solid); overflow-y: auto; padding: 8px 6px; display: flex; flex-direction: column; gap: 1px; }
#types h5 { display: flex; align-items: center; justify-content: space-between; margin: 10px 6px 4px; font-size: var(--wb-fs-xs); font-weight: 600; text-transform: uppercase; letter-spacing: .05em; color: var(--wb-faint); }
#types h5:first-child { margin-top: 2px; }
#types h5 button { padding: 0; width: 20px; height: 20px; display: inline-flex; align-items: center; justify-content: center; color: var(--wb-faint); }
#types h5 button:hover { color: var(--wb-accent-text); }
#types .t { display: flex; align-items: center; gap: 8px; width: 100%; text-align: left; padding: 4px 6px; border: 1px solid transparent; }
#types .t.active { background: var(--wb-accent-soft); border-color: var(--wb-accent-edge); }
#types .t svg { flex: none; display: block; }
#types .t .n { flex: 1; overflow: hidden; text-overflow: ellipsis; }
#types kbd { font: var(--wb-fs-xxs) var(--wb-mono-plain); color: var(--wb-faint); }
#types .edit-types { margin-top: auto; color: var(--wb-accent-text); text-align: left; padding: 8px 6px; display: flex; gap: 6px; align-items: center; }

/* ---- canvas ---- */
#stage { flex: 1; min-width: 0; position: relative; overflow: hidden; background: var(--wb-surface-solid);
  background-image: radial-gradient(var(--wb-border) 1px, transparent 1px); background-size: 20px 20px; }
#canvas, #minimap svg { font-family: Arial, Helvetica, "Liberation Sans", sans-serif; }
/* A board is drawn as SVG draws by default, whatever the page around it says of an svg. */
#canvas, #minimap svg { fill: var(--wb-doc-ink, black); stroke: none; stroke-width: 1; stroke-linecap: butt; stroke-linejoin: miter; }
#canvas { width: 100%; height: 100%; display: block; touch-action: none; user-select: none; cursor: default; }
#canvas.panning { cursor: grabbing; }
.wb-node, .wb-edge, .wb-edge-label, .wb-group text { cursor: pointer; }
.wb-node:hover > :first-child { filter: brightness(0.97); }
.wb-edge:hover .wb-line { stroke-width: 2.5; }
.sel-box { fill: none; stroke: var(--wb-accent); stroke-width: 1.5; stroke-dasharray: 4 3; pointer-events: none; }
.sel-edge { fill: none; stroke: var(--wb-accent); stroke-width: 6; stroke-opacity: .25; pointer-events: none; }
.wb-handle { fill: var(--wb-accent); stroke: var(--wb-surface-solid); stroke-width: 2; cursor: crosshair; }
.ghost { stroke: var(--wb-accent); stroke-width: 1.5; stroke-dasharray: 5 4; fill: none; pointer-events: none; }
.drop-target > :first-child { stroke: var(--wb-accent) !important; stroke-width: 3; }
#editor {
  position: absolute; z-index: 5; resize: none; border: 2px solid var(--wb-accent); border-radius: var(--wb-radius); padding: 6px 8px;
  font: 14px/18px Arial, Helvetica, sans-serif; text-align: center; background: var(--wb-surface-solid); outline: none; box-shadow: 0 4px 16px rgba(0,0,0,.12);
}
#minimap { position: absolute; left: 10px; bottom: 10px; width: 220px; height: 150px; background: var(--wb-surface); border: 1px solid var(--wb-border); border-radius: var(--wb-radius-l); box-shadow: 0 2px 10px rgba(0,0,0,.08); overflow: hidden; cursor: pointer; }
#minimap svg { width: 100%; height: 100%; display: block; }
#minimap-world text { display: none; }
#minimap-view { fill: var(--wb-accent-wash); stroke: var(--wb-accent); stroke-width: 1.5; vector-effect: non-scaling-stroke; }

/* ---- inspector ---- */
#panel { width: 320px; border-left: 1px solid var(--wb-border); background: var(--wb-surface-solid); overflow-y: auto; padding: 12px 14px; }
#panel.hidden { display: none; }
#panel h3 { margin: 4px 0 8px; font-size: var(--wb-fs-m); }
#panel h4 { margin: 16px 0 6px; font-size: var(--wb-fs-xs); text-transform: uppercase; letter-spacing: .05em; color: var(--wb-muted); }
#panel .kind { display: inline-block; font-size: var(--wb-fs-xs); color: var(--wb-accent-text); background: var(--wb-accent-soft); border-radius: var(--wb-radius-s); padding: 1px 6px; margin-right: 6px; }
#panel .desc { color: var(--wb-muted); margin: 4px 0 8px; }
#panel textarea { width: 100%; min-height: 120px; font: var(--wb-fs-s)/1.5 var(--wb-mono); border: 1px solid var(--wb-control-border); border-radius: var(--wb-radius); padding: 8px; resize: vertical; }
#panel .row { display: flex; gap: 6px; margin-top: 6px; flex-wrap: wrap; }
#panel .issue { font-size: var(--wb-fs-s); padding: 3px 0; border-bottom: 1px solid var(--wb-hover); cursor: pointer; }
#panel .issue.error { color: var(--wb-danger); }
#panel .issue.warn { color: var(--wb-warn-text-soft); }
#panel .keys { display: grid; grid-template-columns: auto 1fr; align-items: start; justify-items: start; gap: 3px 10px; font-size: var(--wb-fs-s); color: var(--wb-muted-strong); }
#panel kbd { font: var(--wb-fs-xs) var(--wb-mono-plain); background: var(--wb-hover); border: 1px solid var(--wb-border); border-radius: var(--wb-radius-xs); padding: 0 4px; }

/* ---- bottom bar ---- */
#bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 4px 8px; border-top: 1px solid var(--wb-border); background: var(--wb-surface-solid); }
#bar .cluster { display: flex; align-items: center; gap: 2px; }
.zoom { display: flex; align-items: center; background: var(--wb-hover); border-radius: var(--wb-radius-l); }
.zoom .icon-btn:hover, .zoom .zoom-level:hover { background: var(--wb-border); }
.zoom-level { min-width: 52px; height: var(--wb-control); font-size: var(--wb-fs-s); font-variant-numeric: tabular-nums; }
.sep { width: 1px; height: 20px; background: var(--wb-border); margin: 0 6px; }
#issues { font-size: var(--wb-fs-s); color: var(--wb-muted); }
#issues.bad { color: var(--wb-danger); cursor: pointer; }
#toast { position: fixed; left: 50%; bottom: 56px; transform: translateX(-50%); background: var(--wb-toast); color: var(--wb-on-toast); padding: 8px 14px; border-radius: var(--wb-radius-l); font-size: var(--wb-fs-m); z-index: 30; }

/* ---- settings modal ---- */
#settings { position: fixed; inset: 0; z-index: 20; }
.modal-backdrop { position: absolute; inset: 0; background: var(--wb-backdrop); }
.modal { position: absolute; left: 50%; top: 50%; transform: translate(-50%,-50%); width: min(880px, 94vw); height: min(640px, 90vh);
  background: var(--wb-surface-solid); border-radius: var(--wb-radius-xxl); box-shadow: 0 20px 60px rgba(0,0,0,.25); display: flex; flex-direction: column; overflow: hidden; }
.modal header { display: flex; align-items: center; justify-content: space-between; padding: 8px 10px 0 14px; border-bottom: 1px solid var(--wb-border); }
.modal nav { display: flex; gap: 4px; }
.modal nav button { border-radius: var(--wb-radius) 6px 0 0; padding: 8px 12px; color: var(--wb-muted); border-bottom: 2px solid transparent; }
.modal nav button.on { color: var(--wb-text-stronger); font-weight: 600; border-bottom-color: var(--wb-accent); }
.modal-body { flex: 1; min-height: 0; overflow: auto; }
.types { display: grid; grid-template-columns: 230px 1fr; height: 100%; }
.type-list { border-right: 1px solid var(--wb-border); overflow-y: auto; padding: 8px; display: flex; flex-direction: column; gap: 2px; }
.type-row { display: flex; align-items: center; gap: 8px; text-align: left; padding: 5px 6px; }
.type-row.on { background: var(--wb-accent-soft); }
.type-row .mini svg { display: block; }
.type-row .tname { flex: 1; display: flex; flex-direction: column; line-height: 1.2; }
.type-row em { font-style: normal; font-size: var(--wb-fs-xs); color: var(--wb-faint); }
.type-row .count { font-size: var(--wb-fs-xs); color: var(--wb-faint); font-variant-numeric: tabular-nums; }
.add-type { display: flex; align-items: center; gap: 6px; color: var(--wb-accent-text); margin-top: 6px; padding: 6px; }
.type-form, .board-form { padding: 16px 20px; overflow-y: auto; display: flex; flex-direction: column; gap: 14px; }
.board-form { max-width: 560px; }
.type-form > div { display: flex; flex-direction: column; gap: 14px; }
.type-form label, .board-form label, .field { display: flex; flex-direction: column; gap: 6px; font-weight: 600; font-size: var(--wb-fs-s); color: var(--wb-text); }
.type-form small, .board-form small { font-weight: 400; color: var(--wb-faint); }
.type-form input:not([type]), .board-form input:not([type]), .type-form input[type=number] {
  font: inherit; font-weight: 400; border: 1px solid var(--wb-control-border); border-radius: var(--wb-radius); padding: 6px 8px; }
.type-form input:focus, .board-form input:focus { outline: 2px solid var(--wb-accent-edge); border-color: var(--wb-accent); }
.preview { display: flex; justify-content: center; align-items: center; min-height: 120px; border-radius: var(--wb-radius-l); background: var(--wb-sunken);
  background-image: radial-gradient(var(--wb-border) 1px, transparent 1px); background-size: 16px 16px; }
.preview svg { max-width: 100%; max-height: 180px; }
.shapes { display: grid; grid-template-columns: repeat(auto-fill, minmax(76px, 1fr)); gap: 4px; }
.shapes button { display: flex; flex-direction: column; align-items: center; gap: 2px; border: 1px solid var(--wb-border); padding: 6px 2px 4px; font-weight: 400; font-size: var(--wb-fs-xs); color: var(--wb-muted); }
.shapes button.on { border-color: var(--wb-accent); background: var(--wb-accent-soft); color: var(--wb-accent-text-deeper); }
.swatches { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.sw { width: 24px; height: 24px; padding: 0; border-radius: var(--wb-radius); border: 1.5px solid; }
.sw.default { border: 1.5px dashed var(--wb-control-border); color: var(--wb-faint); font-size: var(--wb-fs-s); line-height: 1; }
.sw.on { outline: 2px solid var(--wb-accent); outline-offset: 2px; }
.sw-custom { width: 28px; height: 26px; padding: 0; border: none; background: none; cursor: pointer; }
.seg { display: inline-flex; background: var(--wb-hover); border-radius: var(--wb-radius-l); padding: 2px; align-self: flex-start; }
.seg button { font-weight: 400; padding: 4px 12px; }
.seg button.on { background: var(--wb-surface-solid); box-shadow: 0 1px 2px rgba(0,0,0,.12); font-weight: 600; }
.row3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
.checks { display: flex; gap: 18px; }
.checks label { flex-direction: row; align-items: center; font-weight: 400; gap: 6px; }

#canvas.can-pan { cursor: grab; }
.marquee { fill: var(--wb-accent-wash); stroke: var(--wb-accent); stroke-width: 1; stroke-dasharray: 4 3; vector-effect: non-scaling-stroke; pointer-events: none; }
#selbar { position: absolute; z-index: 4; transform: translateX(-50%); display: flex; align-items: center; gap: 2px; padding: 3px; background: var(--wb-surface-solid);
  border: 1px solid var(--wb-border); border-radius: var(--wb-radius-l); box-shadow: 0 2px 10px rgba(0,0,0,.1); font-size: var(--wb-fs-s); }
#selbar span { color: var(--wb-muted); padding: 0 6px; }
#panel select { width: 100%; font: inherit; padding: 5px 6px; border: 1px solid var(--wb-control-border); border-radius: var(--wb-radius); }

/* ---- docs panel ---- */
#docs { width: 440px; border-left: 1px solid var(--wb-border); background: var(--wb-surface-solid); display: flex; flex-direction: column; min-height: 0; }
#docs header { display: flex; align-items: center; gap: 8px; padding: 8px 8px 8px 14px; border-bottom: 1px solid var(--wb-border); }
#docs .doc-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#docs .kind { display: inline-block; font-size: var(--wb-fs-xs); color: var(--wb-accent-text); background: var(--wb-accent-soft); border-radius: var(--wb-radius-s); padding: 1px 6px; margin-right: 6px; }
#docs .seg { display: inline-flex; background: var(--wb-hover); border-radius: var(--wb-radius-l); padding: 2px; }
#docs .seg button { padding: 3px 10px; font-size: var(--wb-fs-s); }
#docs .seg button.on { background: var(--wb-surface-solid); box-shadow: 0 1px 2px rgba(0,0,0,.12); font-weight: 600; }
#docs .doc-note { margin: 10px 14px 0; padding: 8px 10px; background: var(--wb-warn-softer); border: 1px solid var(--wb-warn-edge); border-radius: var(--wb-radius); font-size: var(--wb-fs-s); color: var(--wb-warn-text); }
#docs textarea { width: auto; flex: 1; margin: 12px 14px 14px; border: 1px solid var(--wb-control-border); border-radius: var(--wb-radius-l); padding: 10px 12px; resize: none;
  font: var(--wb-fs-m)/1.55 var(--wb-mono); outline: none; }
#docs textarea:focus { border-color: var(--wb-accent); box-shadow: 0 0 0 3px var(--wb-accent-edge-soft); }
#docs article { flex: 1; overflow-y: auto; padding: 6px 20px 20px; font-size: var(--wb-fs-l); line-height: 1.6; color: var(--wb-text-strong); }
.md h1, .md h2, .md h3 { line-height: 1.25; margin: 1.1em 0 .5em; }
.md h1 { font-size: 1.5em; } .md h2 { font-size: 1.25em; } .md h3 { font-size: 1.05em; }
.md p, .md ul, .md ol, .md pre, .md blockquote, .md table { margin: 0 0 .8em; }
.md code { font: var(--wb-fs-code) var(--wb-mono); background: var(--wb-hover); border-radius: var(--wb-radius-s); padding: 1px 4px; }
.md pre { background: var(--wb-sunken-cool); border-radius: var(--wb-radius-l); padding: 10px 12px; overflow-x: auto; }
.md pre code { background: none; padding: 0; }
.md blockquote { border-left: 3px solid var(--wb-border); padding-left: 12px; color: var(--wb-muted); }
.md table { border-collapse: collapse; } .md th, .md td { border: 1px solid var(--wb-border); padding: 4px 8px; }
.md a { color: var(--wb-accent-text); }
.md .empty { color: var(--wb-faint); }
.wb-doc { cursor: pointer; }
.wb-doc:hover rect { fill: var(--wb-accent-edge-soft); }
main.no-types #types { display: none; }

/* ---- discussion panel ---- */
#thread { width: 400px; border-left: 1px solid var(--wb-border); background: var(--wb-surface-solid); display: flex; flex-direction: column; min-height: 0; }
#thread header { display: flex; align-items: center; gap: 8px; padding: 8px 8px 8px 14px; border-bottom: 1px solid var(--wb-border); }
#thread .doc-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#thread .kind { display: inline-block; font-size: var(--wb-fs-xs); border-radius: var(--wb-radius-s); padding: 1px 6px; margin-right: 6px; }
#thread .kind.disc { color: var(--wb-warn-text); background: var(--wb-warn-soft); }
#thread .comments { flex: 1; overflow-y: auto; padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; }
#thread .comments .empty { color: var(--wb-faint); margin: auto; }
#thread .comment { border: 1px solid var(--wb-border); border-radius: var(--wb-radius-xl); padding: 8px 12px; font-size: var(--wb-fs-m); line-height: 1.5; }
#thread .comment.first { background: var(--wb-warn-softer); border-color: var(--wb-warn-edge); }
#thread .comment .meta { display: flex; gap: 8px; align-items: baseline; font-size: var(--wb-fs-s); color: var(--wb-muted); margin-bottom: 2px; }
#thread .comment .meta b { color: var(--wb-text-strong); }
#thread .comment .md p:last-child { margin-bottom: 0; }
#thread .composer { border-top: 1px solid var(--wb-border); padding: 10px 14px 12px; display: flex; flex-direction: column; gap: 8px; }
#thread .composer textarea { width: auto; min-height: 72px; resize: vertical; border: 1px solid var(--wb-control-border); border-radius: var(--wb-radius-l); padding: 8px 10px; font: var(--wb-fs-m)/1.5 var(--wb-font-plain); outline: none; }
#thread .composer textarea:focus { border-color: var(--wb-warn); box-shadow: 0 0 0 3px var(--wb-warn-soft); }
#thread .composer .row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
#thread .composer label { font-size: var(--wb-fs-s); color: var(--wb-muted); display: flex; align-items: center; gap: 6px; }
#thread .composer input { width: 110px; font: inherit; border: 1px solid var(--wb-border); border-radius: var(--wb-radius-sm); padding: 2px 6px; }
.wb-discussion { cursor: pointer; }
.wb-discussion:hover rect { fill: var(--wb-warn-soft); }

/* Resizable right-side panels */
#panel, #docs, #thread { position: relative; }
.resize-handle { position: absolute; left: -3px; top: 0; bottom: 0; width: 7px; cursor: col-resize; z-index: 5; }
.resize-handle::after { content: ""; position: absolute; left: 3px; top: 0; bottom: 0; width: 1px; background: transparent; transition: background .1s; }
.resize-handle:hover::after, body.resizing .resize-handle::after { background: var(--wb-accent); width: 2px; left: 2px; }
body.resizing { cursor: col-resize; user-select: none; }
body.resizing * { cursor: col-resize !important; }

/* Edge route handles */
.wb-end { fill: var(--wb-surface-solid); stroke: var(--wb-accent); stroke-width: 2; cursor: move; }
.wb-end:hover { fill: var(--wb-accent-soft); }
.wb-via { fill: var(--wb-accent); stroke: var(--wb-surface-solid); stroke-width: 1.5; cursor: move; }

/* ---- no board to show ---- */
#empty { position: fixed; inset: 0; z-index: 40; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; background: var(--wb-surface-solid); color: var(--wb-muted); text-align: center; padding: 24px; }
#empty-icon svg { width: 40px; height: 40px; }
#empty h2 { margin: 0; font-size: var(--wb-fs-xl); font-weight: 600; color: var(--wb-text); max-width: 420px; }
`;
