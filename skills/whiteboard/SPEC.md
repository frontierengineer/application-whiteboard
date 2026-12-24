# The whiteboard format (`.whiteboard`), v1

A whiteboard is a text file with **one JSON object per line**. It describes
*what* is on the board and *what it means*; the renderer works out sizes,
positions and arrow routes. People edit it in the editor, agents
edit the lines directly, and both see each other's changes live.

## Lines

The first key of each line says what it is, and its value is the id.

```jsonl
{"board":"Bookshop","direction":"LR"}
{"def":"program","shape":"rect","desc":"A program we run"}
{"def":"records","shape":"cylinder","color":"gray","desc":"Where records are kept"}
{"def":"notices","shape":"ellipse","color":"blue","desc":"A list of what happened, read later"}
{"def":"later","kind":"edge","line":"dashed","desc":"Read when there is time"}
{"group":"shop","label":"The shop"}
{"node":"till","type":"program","label":"Till","in":"shop"}
{"node":"stock","type":"records","label":"Stock","sub":"SQLite"}
{"node":"sales","type":"notices","label":"Sales"}
{"edge":"till-stock","from":"till","to":"stock","label":"takes one off"}
{"edge":"till-sales","from":"till","to":"sales","type":"later"}
// Lines starting with // are comments. Blank lines are fine.
```

| Kind    | Purpose |
|---------|---------|
| `board` | Board settings. At most one line. |
| `def`   | A **type**: a named look *and* meaning for nodes (or edges). |
| `node`  | A thing on the board. |
| `edge`  | An arrow between two nodes. |
| `group` | A labeled container; nodes join it with `"in"`. |

Nodes, edges and groups share one id namespace. Defs have their own. Ids are
short, lowercase, meaningful: `book-stock`, not `n17`.

## Types carry meaning

Define each kind of thing once with `def`, then give nodes a `type`. The
`desc` says what the type *means*. It goes in the legend, and agents read it to
understand the board. Changing a def restyles every node of that type.

Built-in types (you can override them): `box` (default node), `note` (yellow
sticky), `label` (plain text), `flow` (default edge).

## Fields

**board**: `board` (name; not drawn) · `direction`: `LR` (default) | `TB` | `RL` | `BT` ·
`legend`: false to hide · `legendx`, `legendy`: legend card's top-left corner
(default: below the diagram) · `route`: default edge route · `gap`: spacing
multiplier (default 1) · `desc`

**def (node)**: `def` · `desc` · `shape` · `w`, `h` (default size) · `maxw`
(widest it may grow before wrapping) · `color` · `fill` · `stroke` · `text`
(text color) · `dash` (dashed border) · `bold`

**def (edge)**: `def` · `kind`: `"edge"` · `desc` · `line` · `arrow` · `route` · `color` · `width`

**node**: `node` · `type` · `label` (defaults to the id; `\n` for a line break) ·
`sub` (smaller second line, e.g. the technology) · `desc` (one-line tooltip) ·
`doc` (markdown documentation; see below) · `in` (group id) · `x`, `y` (pin; see below) · `w`, `h` (fixed size;
rarely needed) · any def style field to override just this node

**edge**: `edge` · `from` · `to` · `label` · `type` · `desc` · `doc` · `line`: `solid` |
`dashed` | `dotted` · `arrow`: `end` (default) | `start` | `both` | `none` ·
`route`: `curve` (default) | `elbow` | `straight` · `color` · `width`

`from` and `to` are node ids, or a group id to point at the whole group's box
(deleting the group deletes those edges).

**Routing.** Lines are routed together around boxes and group titles, using
libavoid (the connector router used by Inkscape and Dunnart) to choose sides.
Each end uses whichever side of its box gives the shortest, least bent path.
In a left-to-right board, left and right are preferred, but a line can leave
from the top or bottom when that is clearly better. Ends sharing a side are
spread along it in the order their lines go, so they don't cross. A `curve`
is straight when nothing is in the way, and otherwise takes the shortest way
round with soft corners. An `elbow` uses right angles only, with lines that
share a run spread into parallel tracks. A `straight` line is drawn straight,
whatever is in the way. Labels slide along their line, or just beside it, to
stay clear of boxes and other labels. If libavoid cannot load, a simpler
built-in router is used. Usually leave routing alone. To fix a line by hand:

- `fromSide` / `toSide`: `left` | `right` | `top` | `bottom`, the side the line
  leaves or arrives at.
- `fromPos` / `toPos`: where on that side, 0–1 (0 = top or left end).
- `via`: `[[x, y], …]` bend points the line passes through, in board
  coordinates. Like pins, use them only when you mean it.

```jsonl
{"edge":"till-shelf","from":"till","to":"shelf","toSide":"left","toPos":0.25,"via":[[300,180]]}
```

**group**: `group` · `label` · `in` (parent group) · `color` · `desc`

**shapes**: `rect` `rounded` `pill` `ellipse` `circle` `diamond` `hexagon`
`cylinder` (database) `queue` (horizontal cylinder) `document` `note` `text`

**colors**: `gray` `blue` `green` `red` `orange` `yellow` `purple` `teal`
`pink` `white` `black` `none`, or `#hex`. `color` sets a matching light fill,
dark stroke and text together; `fill` / `stroke` / `text` set one each.

## Docs

`doc` holds markdown documentation for a node or edge, as one JSON string
(newlines are `\n`). The editor shows a docs icon on the node, or after an
edge's label (an edge needs a `label` for the icon to show), and opens it in a
markdown panel. Use `desc` for a short tooltip and `doc` for anything longer:
responsibilities, APIs, decisions, links.

```jsonl
{"node":"till","type":"program","label":"Till","doc":"# Till\n\nTakes payment and prints the receipt.\n\n- cash\n- cards"}
```

## Sketches and charts

Two built-in node types hold a drawing instead of a label. Both are normal
nodes: they lay out, pin, group and connect like any other. Their `label` is
a title at the top, and their size comes from the type (or `w`/`h`), never
from the content.

**`sketch`**: `draw` is a list of shapes in the box's own coordinates: 0–100
across, 0–100 down (0,0 is the top-left of the drawing area). The drawing
stretches with the box. Each shape is an object with one of these keys:

| Shape | Form | Options |
|---|---|---|
| `line` | `[[x,y], [x,y], …]` | `arrow`: `end` \| `start` \| `both` |
| `curve` | `[[x,y], …]`, smooth through the points | `arrow` |
| `rect` | `[x, y, w, h]` | `fill`, `radius` (px) |
| `dot` | `[x, y]` | `r` (px, default 3.5), `hollow`, `fill` |
| `text` | `"text"` with `"at": [x, y]` | `size` (px, default 12), `anchor`: `start` \| `middle` \| `end`, `bold` |

All shapes take `color` (palette name or #hex), `width` and `dash` (`true` or
`"dotted"`).

```jsonl
{"node":"tea","type":"sketch","label":"How tea cools","draw":[{"line":[[0,95],[100,95]],"arrow":"end"},{"curve":[[2,8],[20,45],[50,75],[98,88]],"color":"orange","width":2},{"dot":[20,45],"hollow":true},{"text":"Ready to drink","at":[42,38]}]}
```

**`chart`**: `chart` is a [Vega-Lite](https://vega.github.io/vega-lite/) spec.
Data must be inline (`"data": {"values": [...]}`): URLs are never loaded. Size,
background and font are set by the board, so leave out `width`, `height` and
`autosize`.

```jsonl
{"node":"sold","type":"chart","label":"Books sold","chart":{"data":{"values":[{"day":"Mon","books":12},{"day":"Tue","books":9},{"day":"Wed","books":17}]},"mark":"bar","encoding":{"x":{"field":"day","type":"ordinal","sort":null},"y":{"field":"books","type":"quantitative"}}}}
```

Prefer a chart when you have real numbers, and a sketch for an idea's shape.
Give either one a `doc` saying what it shows: that is what an agent reads.

## Discussions

A `discussion` is a comment thread attached to a node or edge (`on`). Each
comment is its own line pointing at its discussion. Comments are shown in
order of `at` (unix seconds), so their position in the file doesn't matter:
append new ones at the end.

```jsonl
{"discussion":"d-till","on":"till"}
{"comment":"c-1765000000","on":"d-till","by":"sam","at":1765000000,"text":"Does the till work with no network?"}
{"comment":"c-1765000300","on":"d-till","by":"agent","at":1765000300,"text":"Yes: it keeps the sales and sends them later."}
```

- The editor shows a small card next to the target: the first ~100 characters
  of the first comment, who posted it and when, and the reply count. Clicking
  it opens the full thread. `dx`/`dy` on the discussion offset the card (set
  by dragging it).
- **Resolving** deletes the discussion and all of its comments. Deleting the
  node or edge it is on does the same.
- Discussions are **never drawn in SVG/PNG exports**. Agents read
  them in the file, and reply by adding a `comment` line at its end.

## Layout and sizing

- **Don't give sizes.** A node's size comes from its type (or shape), and it
  grows to fit its label.
- **Don't give positions** unless you mean it. Nodes without `x`/`y` are laid
  out automatically (layered, following `direction`).
- **`x`,`y` pins a node** with its center at that point. Pinned nodes never
  move. Unpinned nodes that hang only off pinned nodes follow them. Every other
  unpinned node keeps its automatic position, and overlaps are pushed apart.
- Dragging a node in the editor pins it. **Unpin all** in the
  editor removes every pin.
- Line order is drawing order (later lines are drawn on top).

## Editing rules for agents

1. Add, change or delete **whole lines**. One line is one element.
2. Reuse existing `def`s. Add a new def (with a `desc`) only for a genuinely
   new kind of thing.
3. Give edges ids like `from-to` (add `-2` etc. if there is more than one).
4. Deleting a node (or a group): also delete the edges that use it.
5. Check the file after editing: `node check.mjs <file>`, with the `check.mjs`
   beside this file. It reports bad references, unknown types and fields, and
   duplicate ids, each with its line number.
6. To join a discussion, add a `comment` line. Don't edit or delete other
   people's comments; resolve only when asked or when the question is settled.
