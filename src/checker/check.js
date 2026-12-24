// What the Skill's checker says of a whiteboard file: skills/whiteboard/check.mjs
// is main.js beside this file, bundled by scripts/embed-check.mjs.

import fs from 'node:fs';
import { Board } from '../core/doc.js';
import { validate } from '../core/schema.js';

export const lineOf = (file, issue) => `${file}:${issue.line ?? '?'}: ${issue.level}: ${issue.msg}${issue.id ? ` [${issue.id}]` : ''}`;

/** The lines to print of a file, and whether it holds an error. */
export function checkFile(file) {
  const issues = validate(Board.parse(fs.readFileSync(file, 'utf8')));
  const errors = issues.filter((issue) => issue.level === 'error').length;
  const warnings = issues.length - errors;
  return { lines: [...issues.map((issue) => lineOf(file, issue)), issues.length ? `${errors} error(s), ${warnings} warning(s)` : 'ok'], failed: errors > 0 };
}
