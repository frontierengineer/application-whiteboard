#!/usr/bin/env node
// Writes libavoid's WebAssembly into vendor/libavoid/libavoid.wasm.js as
// base64, so the Panel's bundle carries it: Frontier bundles what an
// Application imports and serves it nothing else.
//
//   node scripts/embed-libavoid.mjs                 the one libavoid-js ships
//   node scripts/embed-libavoid.mjs libavoid.wasm   a build of your own
//
// Run it after libavoid-js changes version; test/application.test.ts fails
// while the two differ.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = dirname(dirname(fileURLToPath(import.meta.url)));
const wasm = readFileSync(process.argv[2] ?? join(repo, 'node_modules', 'libavoid-js', 'dist', 'libavoid.wasm'));
writeFileSync(join(repo, 'vendor', 'libavoid', 'libavoid.wasm.js'), `// libavoid, Copyright (C) 2004-2015 Monash University, compiled to WebAssembly by
// libavoid-js 0.5.0. LGPL-2.1-or-later: see README.md and LICENSE beside this file.
// Written by scripts/embed-libavoid.mjs.
export const LIBAVOID_WASM = '${wasm.toString('base64')}';
`);
