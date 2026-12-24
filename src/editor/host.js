// What the editor asks of where it runs: a Panel answers through the Session
// that holds the file (src/panel). The editor itself reaches nothing else: no
// address, no browser storage.
//
//   storage    { get(key), set(key, value), remove(key) }: what this screen remembers
//   open(h)    shows the file and follows it: h.doc({ text, version, file, fresh }),
//              h.none(create, heading, act, does), h.problem(message), h.said(message);
//              h.again() when the file is reached again after it was not
//   save(text, base)
//              { saved: true, version } | { saved: false, text, version } | { failed }
//   exportAs(kind, svg)
//              'svg' or 'png'; answers what to say of it, or ''
//   say(token) the editor's words, each by its token in translations.json
//   ask(message, yes)
//              asks the person to agree to what is about to be destroyed;
//              answers whether they did
//   charts()   the Vega-Lite engine, loaded when a board first has a chart
//   router()   libavoid, or a rejection when it cannot load

let host = null;

export function setHost(given) { host = given; }

export const storage = {
  getItem: (key) => host.storage.get(key),
  setItem: (key, value) => host.storage.set(key, String(value)),
  removeItem: (key) => host.storage.remove(key),
};
export const openDocument = (handlers) => host.open(handlers);
export const saveDocument = (text, base) => host.save(text, base);
export const exportAs = (kind, svg) => host.exportAs(kind, svg);
export const chartEngine = () => host.charts();
export const lineRouter = () => host.router();
export const ask = (message, yes) => host.ask(message, yes);

/** The attributes that make a button the Design System's. */
export function dressed(variant, size = '') {
  return ` data-variant="${variant}"${size === '' ? '' : ` data-size="${size}"`}`;
}

const written = (text) => String(text).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** The words kept under a token, each {name} in them filled from values by the host. */
export function say(token, values) {
  return host.say(token, values);
}

/**
 * What a control is and does, as the attributes of its tag: its name and one
 * sentence, which Frontier's info bar shows under the pointer.
 */
export function infoOf(name, sentence) {
  return ` aria-label="${written(name)}" data-info-title="${written(name)}" data-info="${written(sentence)}"`;
}

/** infoOf, from the words under a token and under the token with .info after it. */
export function info(token, values) {
  return infoOf(say(token, values), say(`${token}.info`, values));
}

/** info, set on an element that is already drawn. */
export function tell(element, token, values) {
  const name = say(token, values);
  const sentence = say(`${token}.info`, values);
  element.setAttribute('aria-label', name);
  element.setAttribute('data-info-title', name);
  element.setAttribute('data-info', sentence);
}
