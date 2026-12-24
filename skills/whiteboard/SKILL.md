---
name: whiteboard
description: Read, create and edit .whiteboard files, which hold architecture, flow and concept diagrams as text. Use when a .whiteboard file is named or found, when the user asks for a diagram, a whiteboard or a drawing of a system, or when a picture would explain a design better than words.
---

# Whiteboards (`.whiteboard`)

A whiteboard is a text file with one JSON object per line: `board`, `def` (a
type), `group`, `node`, `edge`, `discussion` or `comment`. You write what is on
it and what it means; sizes, positions and lines are worked out for you. A
person with the file open sees each change you save as you save it.

Read `SPEC.md`, beside this file, before your first edit. It is the whole format.

```jsonl
{"board":"Bookshop","direction":"LR"}
{"def":"program","shape":"rect","desc":"A program we run"}
{"def":"records","shape":"cylinder","color":"gray","desc":"Where records are kept"}
{"node":"till","type":"program","label":"Till"}
{"node":"stock","type":"records","label":"Stock","sub":"SQLite"}
{"edge":"till-stock","from":"till","to":"stock","label":"takes one off"}
```

## Workflow

1. **Read the file first**, and again before each later edit: a person may have
   changed it. The `def` lines say what each type means; use that meaning.
   A node's or edge's `doc` holds its detail in markdown. Keep it true when you
   change what it describes.
2. **Edit whole lines** and leave the others as they are. Reuse the types there.
   Give nodes meaningful ids, and edges `from-to` ids. Leave out `x`, `y`, `w`
   and `h`, and never change an `x` or `y` that is there: a person placed it.
   For a new whiteboard, name the file for what it shows, ending in
   `.whiteboard`.
3. **Check it:** `node <this folder>/check.mjs <file>`. Fix every error, and
   read each warning: an unknown field is usually a typo. Where there is no
   Node, read your lines again against `SPEC.md`.
4. **Drawings:** for real numbers use a `chart` node, a Vega-Lite spec with its
   data inline; for the shape of an idea, a `sketch` node. Give either a `doc`
   saying what it shows.
5. **Discussions:** a `discussion` line is a thread a person or an Agent left on
   a node or edge, and its `comment` lines are what was said. Look for them when
   you read the file. Reply by adding a `comment` line at the end, with `by` your
   name and `at` the time in unix seconds. Resolve one, by deleting its line and
   its comments, only when asked or once it is settled.

Write the file with your file tools where you have them, not through a shell: a
file you edited so can be opened from the conversation. When you are done, tell
the person its path.
