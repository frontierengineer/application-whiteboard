# Whiteboard

Diagrams a person and an Agent draw together. A whiteboard is a text file of
boxes and lines, laid out by itself, and what either changes shows for the
other as it happens.

It is an Application for Frontier. A file ending in `.whiteboard` opens in its
editor, wherever the Session that holds the file runs.

## Try it

1. Install Whiteboard.
2. Open a `.whiteboard` file of a Session, or put the Whiteboard panel in a
   deck and choose **New whiteboard**.
3. Ask an Agent to add to it, and watch it do so.

## The file

Each line is one JSON object: a type, a box, a line between two boxes, a group.

```jsonl
{"board":"Bookshop","direction":"LR"}
{"def":"program","shape":"rect","desc":"A program we run"}
{"def":"records","shape":"cylinder","color":"gray","desc":"Where records are kept"}
{"node":"till","type":"program","label":"Till"}
{"node":"stock","type":"records","label":"Stock","sub":"SQLite"}
{"edge":"till-stock","from":"till","to":"stock","label":"takes one off"}
```

It says what is on the board and what it means. Sizes, places and the way each
line takes are worked out, until a person drags a box, which then stays where
it was put. The whole format is in
[`skills/whiteboard/SPEC.md`](skills/whiteboard/SPEC.md).

## What you can do

- Double-click empty space to add a box, and a box, line or group to edit its
  label. Drag from a box's dot to another box to connect them.
- Choose a type on the left for what you add next. **Edit types** changes how a
  type looks and what it means, and the legend follows.
- Drag a line to bend it, or either of its ends along a box. **Reset route**
  lets it find its own way again.
- Press **D** on a box or line to write documentation for it, and **C** to start
  a discussion, which an Agent reads and answers in the file.
- Put a small drawing or a Vega-Lite chart in a box, with the types `sketch` and
  `chart`.
- Select several boxes and press **Group**.
- Save the board as a picture with **SVG** or **PNG**, beside the file:
  `plan.svg` for `plan.whiteboard`.

The Inspector, at the bottom right, lists every key.

## Two at once

- What an Agent or another program writes to the file shows in the panel as it
  happens.
- A save is made only over the version that was read. When the file changed
  meanwhile, the panel asks which to keep.
- While the file's Worker cannot be reached the panel keeps trying. Once it can,
  what changed meanwhile is shown, and an edit that was not saved is saved.

## What an Agent is given

Installing Whiteboard gives every Agent the Skill `whiteboard`, in
[`skills/whiteboard`](skills/whiteboard): how to work on a whiteboard, the whole
format, and `check.mjs`, which says what is wrong with a file and needs only
Node.

## How it is built

| Path | Holds |
| --- | --- |
| `surface.ts`, `src/panel/` | the panel: what the editor asks for, answered by Frontier |
| `src/editor/` | the editor, in Frontier's Design System |
| `src/core/` | the format, its checks, the layout and the drawing |
| `src/checker/` | the Skill's checker, before it is bundled |
| `skills/whiteboard/` | the Skill |
| `vendor/libavoid/` | the library that routes the lines, under its own licence |
| `translations.json` | every word a person reads |

Nothing runs on the host or on a Worker, and nothing is asked of the network.

## Working on it

    npm ci
    FRONTIER_REPO=/path/to/frontier node scripts/check.mjs

runs the typecheck, the tests and the bundle, with a checkout of Frontier at
that path.

Two files are written by scripts, both with `npm run embed`, which takes
`FRONTIER_REPO` too: `skills/whiteboard/check.mjs`, after the format, its checks
or their words change, and `vendor/libavoid/libavoid.wasm.js`, after
`libavoid-js` changes version, when `source.tar.gz` beside it changes with it.

## License

MIT. See [LICENSE](LICENSE).

`vendor/libavoid` is libavoid, Copyright (C) 2004-2015 Monash University, under
the GNU Lesser General Public License, version 2.1 or later. Its licence, its
source and how to use a build of your own are in
[`vendor/libavoid`](vendor/libavoid/README.md).
