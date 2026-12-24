// The editor's document, which it draws into.

import { say, info } from './host.js';

export const markup = () => `
<main>
  <nav id="types" aria-label="${say('types.title')}"></nav>
  <div id="stage">
    <svg id="canvas" xmlns="http://www.w3.org/2000/svg">
      <g id="world"></g>
    </svg>
    <textarea id="editor" spellcheck="false" hidden${info('canvas.label')}></textarea>
    <div id="selbar" hidden></div>
    <div id="empty" hidden><div id="empty-icon"></div><h2 id="empty-heading"></h2><button id="empty-act" class="text-btn" hidden></button></div>
    <div id="minimap" hidden><svg id="minimap-svg"><g id="minimap-world"></g><rect id="minimap-view"/></svg></div>
  </div>
  <aside id="panel" class="hidden"></aside>
  <aside id="docs" hidden></aside>
  <aside id="thread" hidden></aside>
</main>
<footer id="bar">
  <div class="cluster">
    <button id="types-toggle" class="icon-btn"${info('bar.types')}></button>
    <span class="sep"></span>
    <div class="zoom">
      <button id="zoom-out" class="icon-btn"${info('bar.zoom_out')}></button>
      <button id="zoom-reset" class="zoom-level"${info('bar.zoom_reset')}>100%</button>
      <button id="zoom-in" class="icon-btn"${info('bar.zoom_in')}></button>
    </div>
    <button id="minimap-toggle" class="icon-btn"${info('bar.minimap')}></button>
    <button id="legend-toggle" class="icon-btn"${info('bar.legend')}></button>
    <span class="sep"></span>
    <button id="fit" class="icon-btn"${info('bar.fit')}></button>
    <button id="pinall" class="icon-btn"${info('bar.pin_all')}></button>
    <button id="unpinall" class="icon-btn"${info('bar.unpin_all')}></button>
    <span class="sep"></span>
    <button id="undo" class="icon-btn"${info('bar.undo')}></button>
    <button id="redo" class="icon-btn"${info('bar.redo')}></button>
  </div>
  <button id="issues"${info('bar.issues')}></button>
  <div class="cluster">
    <button id="toggle-panel" class="icon-btn"${info('bar.inspector')}></button>
    <button id="svg" class="text-btn"${info('bar.svg')}>${say('bar.svg')}</button>
    <button id="png" class="text-btn"${info('bar.png')}>${say('bar.png')}</button>
    <button id="settings-btn" class="icon-btn"${info('bar.settings')}></button>
  </div>
</footer>
<div id="toast" hidden></div>
`;
