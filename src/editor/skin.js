// What the editor's --wb-* properties are: every colour, face, size and corner
// comes from a token of Frontier's Design System, so the editor follows the
// palette, the scheme, the type scale and the density a person chose. The
// --wb-doc-* properties recolour the board as it is drawn in the editor (see
// theme.js); an export keeps the board's own colours.

export const SKIN = `
:root {
  --wb-border: var(--frontier-color-divider);
  --wb-surface: var(--frontier-color-surface);
  --wb-surface-solid: var(--frontier-color-surface);
  --wb-accent: var(--frontier-color-primary);
  --wb-faint: var(--frontier-color-text-muted);
  --wb-muted: var(--frontier-color-text-muted);
  --wb-muted-strong: var(--frontier-color-text-muted);
  --wb-accent-soft: var(--frontier-color-selected);
  --wb-accent-text: var(--frontier-color-primary-text);
  --wb-accent-text-deeper: var(--frontier-color-primary-text);
  --wb-hover: var(--frontier-color-hover);
  --wb-control-border: var(--frontier-color-control-border);
  --wb-text: var(--frontier-color-text);
  --wb-text-strong: var(--frontier-color-text);
  --wb-text-stronger: var(--frontier-color-text);
  --wb-warn-soft: color-mix(in oklab, var(--frontier-color-warning) 14%, var(--frontier-color-surface));
  --wb-warn-softer: color-mix(in oklab, var(--frontier-color-warning) 14%, var(--frontier-color-surface));
  --wb-accent-edge: color-mix(in oklab, var(--frontier-color-primary) 40%, transparent);
  --wb-accent-edge-soft: color-mix(in oklab, var(--frontier-color-primary) 40%, transparent);
  --wb-danger: var(--frontier-color-danger);
  --wb-warn-edge: color-mix(in oklab, var(--frontier-color-warning) 45%, transparent);
  --wb-warn: var(--frontier-color-warning);
  --wb-warn-text: var(--frontier-color-warning);
  --wb-warn-text-soft: var(--frontier-color-warning);
  --wb-sunken: var(--frontier-color-surface-sunken);
  --wb-sunken-cool: var(--frontier-color-surface-sunken);
  --wb-background: var(--frontier-color-background);
  --wb-accent-wash: color-mix(in oklab, var(--frontier-color-primary) 8%, transparent);
  --wb-backdrop: var(--frontier-color-backdrop);
  --wb-toast: var(--frontier-color-text);
  --wb-on-toast: var(--frontier-color-background);
  --wb-fs-xs: var(--frontier-font-size-caption);
  --wb-fs-xxs: var(--frontier-font-size-caption);
  --wb-fs-s: var(--frontier-font-size-small);
  --wb-fs-code: var(--frontier-font-size-small);
  --wb-fs-m: var(--frontier-font-size-small);
  --wb-fs-l: var(--frontier-font-size-body);
  --wb-font: var(--frontier-font-text);
  --wb-font-plain: var(--frontier-font-text);
  --wb-mono: var(--frontier-font-code);
  --wb-mono-plain: var(--frontier-font-code);
  --wb-radius-s: var(--frontier-radius-small);
  --wb-radius-xs: var(--frontier-radius-small);
  --wb-radius-sm: var(--frontier-radius-small);
  --wb-radius: var(--frontier-radius-medium);
  --wb-radius-l: var(--frontier-radius-large);
  --wb-radius-xl: var(--frontier-radius-large);
  --wb-control: var(--frontier-control-height);
  --wb-radius-xxl: var(--frontier-radius-large);
  --wb-fs-xl: var(--frontier-font-size-heading-4);
  --wb-doc-ink: var(--frontier-color-text);
  --wb-doc-paper: var(--frontier-color-surface);
  --wb-doc-muted: var(--frontier-color-text-muted);
  --wb-doc-faint: var(--frontier-color-text-muted);
  --wb-doc-line: var(--frontier-color-divider);
  --wb-doc-group: var(--frontier-color-surface-sunken);
  --wb-doc-warn: var(--frontier-color-warning);
  --wb-doc-warn-soft: color-mix(in oklab, var(--frontier-color-warning) 14%, var(--frontier-color-surface));
  --wb-doc-warn-text: var(--frontier-color-warning);
  --wb-doc-accent: var(--frontier-color-primary);
  --wb-doc-accent-text: var(--frontier-color-primary-text);
  --wb-doc-accent-soft: var(--frontier-color-selected);
  --wb-doc-gray-fill: color-mix(in oklab, var(--frontier-color-text-muted) 18%, var(--frontier-color-surface));
  --wb-doc-gray-stroke: var(--frontier-color-text-muted);
  --wb-doc-black-stroke: var(--frontier-color-text);
  --wb-doc-blue-fill: color-mix(in oklab, var(--frontier-color-swatch-blue) 20%, var(--frontier-color-surface));
  --wb-doc-blue-stroke: var(--frontier-color-swatch-blue);
  --wb-doc-blue-text: var(--frontier-color-text);
  --wb-doc-green-fill: color-mix(in oklab, var(--frontier-color-swatch-green) 20%, var(--frontier-color-surface));
  --wb-doc-green-stroke: var(--frontier-color-swatch-green);
  --wb-doc-green-text: var(--frontier-color-text);
  --wb-doc-red-fill: color-mix(in oklab, var(--frontier-color-swatch-red) 20%, var(--frontier-color-surface));
  --wb-doc-red-stroke: var(--frontier-color-swatch-red);
  --wb-doc-red-text: var(--frontier-color-text);
  --wb-doc-orange-fill: color-mix(in oklab, var(--frontier-color-swatch-orange) 20%, var(--frontier-color-surface));
  --wb-doc-orange-stroke: var(--frontier-color-swatch-orange);
  --wb-doc-orange-text: var(--frontier-color-text);
  --wb-doc-yellow-fill: color-mix(in oklab, var(--frontier-color-swatch-yellow) 20%, var(--frontier-color-surface));
  --wb-doc-yellow-stroke: var(--frontier-color-swatch-yellow);
  --wb-doc-yellow-text: var(--frontier-color-text);
  --wb-doc-purple-fill: color-mix(in oklab, var(--frontier-color-swatch-violet) 20%, var(--frontier-color-surface));
  --wb-doc-purple-stroke: var(--frontier-color-swatch-violet);
  --wb-doc-purple-text: var(--frontier-color-text);
  --wb-doc-teal-fill: color-mix(in oklab, var(--frontier-color-swatch-teal) 20%, var(--frontier-color-surface));
  --wb-doc-teal-stroke: var(--frontier-color-swatch-teal);
  --wb-doc-teal-text: var(--frontier-color-text);
  --wb-doc-pink-fill: color-mix(in oklab, var(--frontier-color-swatch-pink) 20%, var(--frontier-color-surface));
  --wb-doc-pink-stroke: var(--frontier-color-swatch-pink);
  --wb-doc-pink-text: var(--frontier-color-text);
}
`;
