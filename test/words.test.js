import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Board } from '../src/core/doc.js';
import { validate } from '../src/core/schema.js';
import { layout } from '../src/core/layout.js';
import { renderSVG, renderContent, timeAgo } from '../src/core/render.js';
import { setWords } from '../src/core/words.js';

const BAD = readFileSync(new URL('./bad.whiteboard', import.meta.url), 'utf8');

const said = () => validate(Board.parse(BAD)).map((issue) => `${issue.line}: ${issue.level}: ${issue.msg}`);
const board = () => Board.parse('{"def":"svc","desc":"A service"}\n{"node":"a","type":"svc","label":"A"}\n{"discussion":"t","on":"a"}\n');

test('the core says what is wrong with a board in the words kept in translations.json, where no host brings its own', () => {
  const issues = said();
  assert.ok(issues.length > 20);
  for (const issue of issues) {
    assert.doesNotMatch(issue, /\bissue\.[a-z_.]+/, `${issue} has no words`);
    assert.doesNotMatch(issue, /\{[a-z][A-Za-z0-9_]*\}/, `${issue} has a value not placed`);
  }
  assert.ok(timeAgo(100, 100 + 5 * 60).includes('5'));
});

test('a host that brings its own words has the core say them: issues, the legend\'s heading, a discussion\'s bubble and how long ago', () => {
  const asked = new Set();
  const given = [];
  setWords((token, values) => { asked.add(token); given.push(values); return `«${token}» ${values.count ?? '{count}'} {id}`; });
  try {
    const issues = said();
    assert.ok(issues.length > 20);
    for (const issue of issues) assert.match(issue, /«issue\.[a-z_.]+»/, issue);
    assert.equal(timeAgo(100, 100 + 5 * 60), '«drawn.minutes_ago» 5 {id}');
    assert.deepEqual(given.at(-1), { count: 5 }, 'a count is handed over as a number, for the host to pick its plural form');
    assert.ok(given.every((values) => Object.entries(values).every(([name, value]) => (name === 'count' ? typeof value === 'number' : typeof value === 'string'))), 'what is read from a board is handed over as text');
    const drawn = renderSVG(layout(board())) + renderContent(layout(board()), { discussions: true }).content;
    for (const token of ['drawn.legend', 'drawn.discussion', 'drawn.no_comments']) assert.ok(drawn.includes(`«${token}»`), token);
    assert.ok(asked.has('drawn.just_now') || asked.has('drawn.minutes_ago'));
  } finally {
    setWords(null);
  }
  assert.doesNotMatch(timeAgo(100, 130), /«/, 'the words kept are back');
});
