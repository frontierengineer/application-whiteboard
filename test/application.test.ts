import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { Contributions } from '../../application';
import { registration } from '../surface.ts';
import { STARTER } from '../src/panel/frontier-host.ts';
import { LIBAVOID_WASM } from '../vendor/libavoid/libavoid.wasm.js';
import { Board } from '../src/core/doc.js';
import { validate } from '../src/core/schema.js';

const root = new URL('..', import.meta.url).pathname;
const read = (file: string): string => readFileSync(join(root, file), 'utf8');
const contributions = JSON.parse(read('contributions.json')) as Contributions;
const translations = JSON.parse(read('translations.json')) as Record<string, Record<string, string>>;

test('the id, title and color are what the interface allows', () => {
  assert.equal(contributions.id, 'github.com/frontierengineer/application-whiteboard');
  assert.match(contributions.color, /^#[0-9a-fA-F]{6}$/);
  assert.equal(contributions.title, 'Whiteboard');
});

test('every panel declared is registered, and nothing is registered that is not declared', () => {
  assert.deepEqual(Object.keys(registration.panels), (contributions.surface?.panels ?? []).map((panel) => panel.id));
});

test('.whiteboard files open in the board panel as their File Editor, a panel that opens no others and so may sit in a target', () => {
  assert.deepEqual(contributions.surface?.fileEditors, [{ id: 'board', title: 'Whiteboard', panelId: 'board', filenamePatterns: ['*.whiteboard'] }]);
  const board = contributions.surface?.panels?.find((panel) => panel.id === 'board');
  assert.ok(board !== undefined && board.opens === undefined && board.minWidth >= 1 && board.minHeight >= 1);
});

const editorSources = (): string[] => readdirSync(join(root, 'src/editor')).filter((file) => file.endsWith('.js')).map((file) => `src/editor/${file}`);

test('every word the panel, the editor and the core ask for is translated, and every translation is asked for', () => {
  const source = ['surface.ts', ...readdirSync(join(root, 'src/panel')).filter((file) => file.endsWith('.ts')).map((file) => `src/panel/${file}`), ...editorSources()].map(read).join('\n');
  const asked = new Set([...source.matchAll(/'([a-z]+(?:\.[a-z_]+)+)'/g)].map((match) => match[1]!).filter((token) => !token.startsWith('wb.')));
  for (const match of source.matchAll(/\binfo\((?:[^()']*\? )?'([a-z_.]+)'(?: : '([a-z_.]+)')?|\btell\([a-z]+, '([a-z_.]+)'/g)) {
    for (const token of [match[1], match[2], match[3]]) if (token !== undefined) asked.add(`${token}.info`);
  }
  for (const file of readdirSync(join(root, 'src/core'))) for (const match of read(`src/core/${file}`).matchAll(/\bsay\('([a-z_.]+)'/g)) asked.add(match[1]!);
  const known = Object.keys(translations.en ?? {});
  assert.deepEqual([...asked].filter((token) => !known.includes(token)), [], 'asked for and not translated');
  assert.deepEqual(known.filter((token) => !asked.has(token)), [], 'translated and never asked for');
});

test('every control the editor draws says what it does, in words from the translations', () => {
  const bare: string[] = [];
  for (const file of editorSources()) {
    const source = read(file);
    for (const match of source.matchAll(/<(button|input|select|textarea|a) [^\n]*?(?=<\/?[a-z]|\n|$)/g)) {
      const tag = match[0];
      if (tag.includes('id="empty-act"')) continue;
      if (!/\$\{(?:i\.id \? )?info(?:Of)?\(/.test(tag)) bare.push(`${file}: ${tag.slice(0, 80)}`);
    }
    if (file !== 'src/editor/host.js') assert.equal(/title="|(?<!document)\.title = /.test(source), false, `${file} writes a tooltip of its own`);
  }
  assert.deepEqual(bare, []);
  assert.match(read('src/editor/app.js'), /button\.setAttribute\('data-info', does\)/);
});

test('the editor asks through its host and never through a browser dialog, which a view frame does not have', () => {
  for (const file of editorSources()) {
    assert.equal(read(file).match(/(?<![.\w])(?:confirm|alert|prompt)\(/), null, `${file} opens a browser dialog`);
  }
});

test('the editor\'s stylesheet names no colour, face or size of its own: each is a property set from a Design System token', async () => {
  const { STYLE } = await import('../src/editor/style.js');
  const { SKIN } = await import('../src/editor/skin.js');
  const { DOCUMENT_PROPERTIES } = await import('../src/editor/theme.js');
  assert.deepEqual(STYLE.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g)?.filter((colour: string) => !/^rgba\(0,0,0,/.test(colour)) ?? [], []);
  const used = new Set([...STYLE.matchAll(/var\((--wb-[a-z-]+)/g)].map((match) => match[1]!));
  const set = new Map([...SKIN.matchAll(/^\s*(--wb-[a-z-]+): (.*);$/gm)].map((match) => [match[1]!, match[2]!]));
  assert.deepEqual([...used, ...DOCUMENT_PROPERTIES].filter((property) => !set.has(property)), [], 'used and not set');
  for (const [property, value] of set) assert.match(value, /var\(--frontier-[a-z0-9-]+\)/, `${property} is ${value}`);
});

test('what the panel bundles of the editor reaches no web server and no browser storage', () => {
  const bundled = [...readdirSync(join(root, 'src/editor')).map((file) => `src/editor/${file}`), ...readdirSync(join(root, 'src/core')).map((file) => `src/core/${file}`), ...readdirSync(join(root, 'src/panel')).map((file) => `src/panel/${file}`), 'surface.ts'];
  for (const file of bundled) {
    const reached = read(file).match(/\bfetch\(|\bEventSource\b|\blocalStorage\b|\bsessionStorage\b|from '\/|import\('\/|XMLHttpRequest|\/api\//);
    assert.equal(reached, null, `${file} reaches ${reached?.[0]}`);
  }
});

test('the WebAssembly the bundle carries is the one libavoid-js ships', () => {
  assert.equal(LIBAVOID_WASM, readFileSync(join(root, 'node_modules/libavoid-js/dist/libavoid.wasm')).toString('base64'));
});

test('libavoid is carried with its licence, its source and where to replace it', () => {
  const lock = JSON.parse(read('package-lock.json')) as { packages: Record<string, { version: string; license: string }> };
  const { version, license } = lock.packages['node_modules/libavoid-js']!;
  assert.equal(license, 'LGPL-2.1-or-later');
  assert.equal(read('vendor/libavoid/LICENSE'), read('node_modules/libavoid-js/LICENSE'));
  assert.ok(gunzipSync(readFileSync(join(root, 'vendor/libavoid/source.tar.gz'))).includes(`libavoid-js-${version}/embind/bindings.cpp`), 'the source is the one of the version used');
});

test('a new whiteboard is a board the format takes whole', () => {
  const board = Board.parse(STARTER);
  assert.deepEqual(validate(board).filter((issue: { level: string }) => issue.level === 'error'), []);
  assert.equal(board.serialize(), STARTER);
});

test('package.json has its lock beside it, which the Host needs before it installs and builds the application', () => {
  assert.ok(existsSync(join(root, 'package-lock.json')));
});

test('the buttons that act on a selection, a line, a discussion, a type and an empty Panel are the Design System\'s', async () => {
  const { dressed } = await import('../src/editor/host.js');
  assert.equal(dressed('outline', 'small'), ' data-variant="outline" data-size="small"');
  assert.equal(dressed('primary'), ' data-variant="primary"');
  const drawn = ['src/editor/app.js', 'src/editor/thread.js', 'src/editor/settings.js'].map(read).join('\n');
  for (const button of ['id="docs-btn"', 'id="pin-btn"', 'id="raw-apply"', 'id="raw-delete"', 'data-act="group"', 'data-act="leave"', 'data-act="rename"', 'data-act="ungroup"', 'data-act="docs"', 'data-act="discuss"', 'data-act="reroute"', 'data-resolve', 'type="submit"', 'data-delete']) {
    const tags = [...drawn.matchAll(new RegExp(`<button[^\\n]*?${button}[^\\n]*?(?=<\\/button>)`, 'g'))].map((match) => match[0]);
    assert.ok(tags.length > 0, button);
    for (const tag of tags) assert.match(tag.slice(tag.lastIndexOf('<button')), /\$\{dressed\('(?:outline|primary|ghost)'/, tag.slice(tag.lastIndexOf('<button'), tag.lastIndexOf('<button') + 90));
  }
});

test('every shape, colour, line, arrow, route and direction Settings offers is said in words from the translations', async () => {
  const { SHAPES, PALETTE, EDGE_LINES, EDGE_ARROWS, EDGE_ROUTES, DIRECTIONS } = await import('../src/core/schema.js');
  const terms: Record<string, readonly string[]> = { shape: Object.keys(SHAPES), color: Object.keys(PALETTE), line: EDGE_LINES, arrow: EDGE_ARROWS, route: EDGE_ROUTES, direction: DIRECTIONS };
  const settings = read('src/editor/settings.js');
  const missing: string[] = [];
  for (const [kind, values] of Object.entries(terms)) {
    for (const value of values) {
      const token = `term.${kind}.${value.toLowerCase()}`;
      if (translations.en?.[token] === undefined || !settings.includes(`'${token}'`)) missing.push(token);
    }
  }
  assert.deepEqual(missing, []);
  assert.equal(/>\$\{(?:o|s|name)\}</.test(settings), false, 'Settings writes a term as the format spells it');
  assert.equal(/infoOf\((?:o|s|name)\b/.test(settings), false, 'Settings names a control as the format spells it');
});
