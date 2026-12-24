import fs from 'node:fs';
import { checkFile } from './check.js';

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error('usage: node check.mjs <file.whiteboard> ...');
  process.exitCode = 2;
}
for (const file of files) {
  if (!fs.existsSync(file)) {
    console.error(`no such file: ${file}`);
    process.exitCode = 2;
    continue;
  }
  const { lines, failed } = checkFile(file);
  console.log(lines.join('\n'));
  if (failed) process.exitCode ||= 1;
}
