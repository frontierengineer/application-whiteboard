// Draws the editor's document into the page: its stylesheet, in Frontier's
// Design System (skin.js), and its markup.

import { markup } from './markup.js';
import { SKIN } from './skin.js';
import { STYLE } from './style.js';

export function drawEditor(document) {
  const style = document.createElement('style');
  style.textContent = SKIN + STYLE;
  document.head.append(style);
  document.body.insertAdjacentHTML('afterbegin', markup());
}
