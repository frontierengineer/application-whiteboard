// The board's own colours, as drawn in the editor: each one the format knows
// is drawn through a --wb-doc-* property with the colour itself as its
// fallback. skin.js sets the property, so a board is readable on a dark
// surface, while an export keeps the colour itself. A colour a person typed themselves is left alone.

import { PALETTE, INK, MUTED } from '../core/schema.js';

const NAMED = new Map();
const name = (hex, property) => { if (hex && hex !== 'none' && !NAMED.has(hex.toLowerCase())) NAMED.set(hex.toLowerCase(), property); };

name(INK, 'ink');
name('#374151', 'ink');
name('#ffffff', 'paper');
name('#fff', 'paper');
name(MUTED, 'muted');
name('#9ca3af', 'faint');
name('#d1d5db', 'line');
name('#e5e7eb', 'line');
name('#f9fafb', 'group');
name('#f59e0b', 'warn');
name('#fffbeb', 'warn-soft');
name('#92400e', 'warn-text');
name('#b45309', 'warn-text');
name('#6366f1', 'accent');
name('#4f46e5', 'accent-text');
name('#eef2ff', 'accent-soft');
for (const [colour, roles] of Object.entries(PALETTE)) {
  for (const role of ['fill', 'stroke', 'text']) name(roles[role], `${colour}-${role}`);
}

const through = (hex) => {
  const property = NAMED.get(hex.toLowerCase());
  return property ? `var(--wb-doc-${property}, ${hex})` : hex;
};

/** Drawn SVG or HTML with every colour of the format drawn through its property. */
export function themed(html) {
  return html.replace(/\b(fill|stroke|stop-color)="(#[0-9a-fA-F]{3,6})"|\b(background:)(#[0-9a-fA-F]{3,6})\b/g,
    (_, attribute, value, style, styled) => (attribute ? `${attribute}="${through(value)}"` : `${style}${through(styled)}`));
}

/** The properties themed() draws through, for skin.js to set. */
export const DOCUMENT_PROPERTIES = [...new Set(NAMED.values())].map((property) => `--wb-doc-${property}`);
