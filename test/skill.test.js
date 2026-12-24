import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Board } from '../src/core/doc.js';
import { validate } from '../src/core/schema.js';
import { checkFile } from '../src/checker/check.js';

const root = new URL('..', import.meta.url).pathname;
const [skill] = JSON.parse(readFileSync(join(root, 'contributions.json'), 'utf8')).agents.skills;
const folder = join(root, skill.directory);

// The Skill's folder alone, as an Agent is handed it, and a file to check.
function handed(text) {
  const place = mkdtempSync(join(tmpdir(), 'whiteboard-skill-'));
  cpSync(folder, join(place, 'skill'), { recursive: true });
  const file = join(place, 'a.whiteboard');
  writeFileSync(file, text);
  const run = spawnSync(process.execPath, [join(place, 'skill', 'check.mjs'), file], { encoding: 'utf8' });
  const expected = checkFile(file);
  rmSync(place, { recursive: true, force: true });
  return { run, expected };
}

test('the Skill declared is a folder whose SKILL.md names and describes it', () => {
  const [, matter] = readFileSync(join(folder, 'SKILL.md'), 'utf8').split('---\n');
  assert.match(matter, /^name: [a-z0-9]+(?:-[a-z0-9]+)*$/m);
  assert.match(matter, /^description: \S/m);
  assert.deepEqual(readdirSync(folder).sort(), ['SKILL.md', 'SPEC.md', 'check.mjs']);
});

test('the Skill\'s checker, with nothing beside it, says of a file what the checks of the format say', () => {
  const bad = readFileSync(join(root, 'test', 'bad.whiteboard'), 'utf8');
  const wrong = handed(bad);
  assert.ok(wrong.expected.lines.length > 20);
  assert.deepEqual([wrong.run.stdout.trimEnd().split('\n'), wrong.run.status], [wrong.expected.lines, 1]);
  const right = handed('{"node":"a","label":"A"}\n');
  assert.deepEqual([right.run.stdout, right.run.status], ['ok\n', 0]);
});

test('every example an Agent is shown is a line the format takes', () => {
  for (const file of ['SKILL.md', 'SPEC.md']) {
    const examples = [...readFileSync(join(folder, file), 'utf8').matchAll(/```jsonl\n([\s\S]*?)```/g)].map((match) => match[1]);
    assert.ok(examples.length > 0, file);
    for (const example of examples) {
      const board = Board.parse(example);
      assert.deepEqual(board.records.filter((record) => record.kind === 'invalid'), [], example);
      assert.deepEqual(validate(board).filter((issue) => /field|shape|color/i.test(issue.msg) && issue.level === 'warn'), [], example);
    }
  }
  const [example] = readFileSync(join(folder, 'SKILL.md'), 'utf8').match(/(?<=```jsonl\n)[\s\S]*?(?=```)/);
  assert.deepEqual(validate(Board.parse(example)), []);
});
