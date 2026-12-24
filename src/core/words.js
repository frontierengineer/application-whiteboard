// The core's own words: what the validator says of a board, and the few words
// drawn onto one. They are kept in translations.json, so the Skill's
// checker says them in English; the Panel hands over how Frontier looks a token
// up.

import translations from '../../translations.json' with { type: 'json' };

/** Text with each {name} in it filled from values: what the Skill's checker says with, having no Frontier to place them. */
const placed = (text, values = {}) => text.replace(/\{([a-z][A-Za-z0-9_]*)\}/g, (whole, name) => (name in values ? String(values[name]) : whole));

const kept = (token, values) => placed(translations.en[token] ?? token, values);
let lookup = kept;

/** Has the core ask `given(token, values)` for its words, the values placed by what is given; null goes back to the ones kept. */
export function setWords(given) { lookup = given ?? kept; }

const written = ([name, value]) => [name, name === 'count' && typeof value === 'number' ? value : String(value)];

/** The words under a token with its values placed: a count stays a number, which picks a plural form, and anything else read from a board is placed as written. */
export function say(token, values = {}) {
  return lookup(token, Object.fromEntries(Object.entries(values).map(written)));
}
