# libavoid

This directory is not under the MIT licence of the rest of the repository. It
is libavoid, the library that routes a whiteboard's lines around its boxes,
under the **GNU Lesser General Public License, version 2.1 or later**
([LICENSE](LICENSE)).

- libavoid is Copyright (C) 2004-2015 Monash University, written by Michael
  Wybrow as part of [Adaptagrams](https://www.adaptagrams.org/).
- [libavoid-js](https://github.com/Aksem/libavoid-js), by Vladyslav Hnatiuk and
  contributors, compiles it to WebAssembly and is under the same licence.

Neither is changed here. There is no warranty: see the licence.

| File | What it is |
| --- | --- |
| `libavoid.wasm.js` | `dist/libavoid.wasm` of the npm package `libavoid-js` 0.5.0, byte for byte, as base64 text |
| `source.tar.gz` | the source it is built from: libavoid-js at tag `v0.5.0`, with libavoid from [Aksem/adaptagrams](https://github.com/Aksem/adaptagrams) at tag `v1.0.9` in the place its build looks for it |
| `LICENSE` | the licence |

The archive leaves out what no build needs: the compiled files, examples,
tests and documentation of both.

## Using a build of your own

You may change libavoid and run Whiteboard with your version of it.

1. Unpack `source.tar.gz` and change what you want.
2. In `libavoid-js-0.5.0`, run `python tools/generate.py`, which compiles it
   with Emscripten 7.0.0 in Docker, into `src/generated/`.
3. In this repository, run
   `node scripts/embed-libavoid.mjs /path/to/src/generated/libavoid.wasm`.
4. Install Whiteboard in Frontier from your copy of the repository.

The JavaScript that loads it comes from npm, as the dependency `libavoid-js` in
`package.json`; name your own package there to replace that too.
