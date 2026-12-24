// Board document: parse / edit / serialize a .whiteboard file.
//
// Every line is one record. The first recognized key names the record kind and
// its value is the record's id:
//   {"board": "Title", ...}      board settings (at most one)
//   {"def": "service", ...}      a type definition (node or edge style + meaning)
//   {"node": "api", ...}         a node
//   {"edge": "api-db", ...}      an edge (from/to node ids)
//   {"group": "payments", ...}   a container that nodes join with "in"
//   {"discussion": "d-api", "on": "api"}          a discussion on a node or edge
//   {"comment": "c-1", "on": "d-api", "by", "at", "text"}  one comment in it
// Blank lines and lines starting with // are kept verbatim (kind "remark").
//
// Unmodified lines are written back byte-for-byte so diffs stay minimal.

import { say } from './words.js';

export const KINDS = ['board', 'def', 'node', 'edge', 'group', 'discussion', 'comment'];
// Kinds that share the one id namespace (everything but defs and the board line).
const IDS = new Set(['node', 'edge', 'group', 'discussion', 'comment']);

export class Board {
  constructor(records = []) {
    this.records = records;
  }

  static parse(text) {
    const records = [];
    const lines = text.split(/\r?\n/);
    // Drop the trailing empty element produced by a final newline.
    if (lines.length && lines[lines.length - 1] === '') lines.pop();
    lines.forEach((raw, i) => {
      const line = i + 1;
      const trimmed = raw.trim();
      if (trimmed === '' || trimmed.startsWith('//')) {
        records.push({ kind: 'remark', raw, line });
        return;
      }
      let data;
      try {
        data = JSON.parse(trimmed);
      } catch (e) {
        records.push({ kind: 'invalid', raw, line, error: say('issue.json', { problem: e.message }) });
        return;
      }
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        records.push({ kind: 'invalid', raw, line, error: say('issue.not_object') });
        return;
      }
      const kinds = KINDS.filter((k) => k in data);
      if (kinds.length !== 1) {
        const error = kinds.length
          ? say('issue.kinds', { kinds: kinds.join(', ') })
          : say('issue.no_kind', { kinds: KINDS.join(', ') });
        records.push({ kind: 'invalid', raw, line, data, error });
        return;
      }
      const kind = kinds[0];
      records.push({ kind, id: data[kind] == null ? '' : String(data[kind]), data, raw, line });
    });
    return new Board(records);
  }

  serialize() {
    const out = this.records.map((r) => (r.dirty || r.raw == null ? JSON.stringify(r.data) : r.raw));
    return out.length ? out.join('\n') + '\n' : '';
  }

  clone() {
    return Board.parse(this.serialize());
  }

  // ---- queries -----------------------------------------------------------

  all(kind) {
    return this.records.filter((r) => r.kind === kind);
  }
  get settings() {
    const r = this.records.find((x) => x.kind === 'board');
    return r ? r.data : {};
  }
  get nodes() { return this.all('node'); }
  get edges() { return this.all('edge'); }
  get groups() { return this.all('group'); }
  get discussions() { return this.all('discussion'); }
  get comments() { return this.all('comment'); }

  /** Comments of a discussion, oldest first (by "at", then file order). */
  commentsOf(discussionId) {
    return this.comments
      .map((r, i) => [r, i])
      .filter(([r]) => r.data.on === discussionId)
      .sort((a, b) => (Number(a[0].data.at) || 0) - (Number(b[0].data.at) || 0) || a[1] - b[1])
      .map(([r]) => r);
  }
  get defs() { return this.all('def'); }

  find(kind, id) {
    return this.records.find((r) => r.kind === kind && r.id === id);
  }

  /** Find a node, edge or group by id (they share one namespace). */
  get(id) {
    return this.records.find((r) => IDS.has(r.kind) && r.id === id);
  }

  // ---- edits -------------------------------------------------------------

  /** Shallow-merge a patch into a record. A value of null/undefined deletes the key. */
  update(record, patch) {
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined || v === null) delete record.data[k];
      else record.data[k] = v;
    }
    if (record.kind !== 'invalid' && record.kind !== 'remark') {
      record.id = String(record.data[record.kind]);
    }
    record.dirty = true;
    return record;
  }

  /** Replace a record's whole object (e.g. from a raw-line editor). */
  replace(record, data) {
    const kinds = KINDS.filter((k) => k in data);
    if (kinds.length !== 1) throw new Error(say('issue.one_kind', { names: KINDS.join(', ') }));
    record.kind = kinds[0];
    record.id = String(data[record.kind]);
    record.data = data;
    record.dirty = true;
    delete record.error;
    return record;
  }

  /** Add a record, placed after the last record of the same kind (or at the end). */
  add(data) {
    const kind = KINDS.find((k) => k in data);
    if (!kind) throw new Error(`record needs one of: ${KINDS.join(', ')}`);
    const record = { kind, id: String(data[kind]), data, dirty: true };
    let at = -1;
    for (let i = this.records.length - 1; i >= 0; i--) {
      if (this.records[i].kind === kind) { at = i; break; }
    }
    if (at === -1) {
      // Keep a sensible order: board, defs, groups, nodes, edges.
      const order = ['board', 'def', 'group', 'node', 'edge', 'discussion', 'comment'];
      const rank = order.indexOf(kind);
      for (let i = this.records.length - 1; i >= 0; i--) {
        const rk = order.indexOf(this.records[i].kind);
        if (rk !== -1 && rk <= rank) { at = i; break; }
      }
      if (at === -1 && this.records.some((r) => order.indexOf(r.kind) > rank)) {
        // Everything present belongs after us: insert before the first such record.
        const first = this.records.findIndex((r) => order.indexOf(r.kind) > rank);
        this.records.splice(first, 0, record);
        return record;
      }
    }
    this.records.splice(at === -1 ? this.records.length : at + 1, 0, record);
    return record;
  }

  /** Remove a record. Removing a node also removes its edges; removing a group ungroups its members. */
  remove(record) {
    const removed = [record];
    if (record.kind === 'node' || record.kind === 'group') {
      // Edges can end at a node or at a group's box.
      for (const e of this.edges) {
        if (e.data.from === record.id || e.data.to === record.id) removed.push(e);
      }
    }
    // Discussions go with whatever they are on, and comments with their discussion.
    const on = new Set(removed.filter((r) => r.kind === 'node' || r.kind === 'edge').map((r) => r.id));
    for (const d of this.discussions) if (on.has(d.data.on) && !removed.includes(d)) removed.push(d);
    const threads = new Set(removed.filter((r) => r.kind === 'discussion').map((r) => r.id));
    for (const c of this.comments) if (threads.has(c.data.on) && !removed.includes(c)) removed.push(c);
    if (record.kind === 'group') {
      for (const r of [...this.nodes, ...this.groups]) {
        if (r.data.in === record.id) this.update(r, { in: record.data.in });
      }
    }
    this.records = this.records.filter((r) => !removed.includes(r));
    return removed;
  }

  /** Rename a node/edge/group id and every reference to it. */
  rename(record, newId) {
    const old = record.id;
    if (old === newId) return;
    if (this.get(newId)) throw new Error(say('issue.id_taken', { id: newId }));
    this.update(record, { [record.kind]: newId });
    if (record.kind === 'node' || record.kind === 'group') {
      for (const e of this.edges) {
        if (e.data.from === old) this.update(e, { from: newId });
        if (e.data.to === old) this.update(e, { to: newId });
      }
    }
    if (record.kind === 'group') {
      for (const r of [...this.nodes, ...this.groups]) {
        if (r.data.in === old) this.update(r, { in: newId });
      }
    }
    if (record.kind === 'node' || record.kind === 'edge') {
      for (const d of this.discussions) if (d.data.on === old) this.update(d, { on: newId });
    }
    if (record.kind === 'discussion') {
      for (const c of this.comments) if (c.data.on === old) this.update(c, { on: newId });
    }
  }

  /** A fresh id with the given prefix that is not yet used. */
  uniqueId(prefix) {
    const base = slug(prefix) || 'item';
    if (!this.get(base)) return base;
    for (let i = 2; ; i++) {
      const id = `${base}-${i}`;
      if (!this.get(id)) return id;
    }
  }
}

export function slug(s) {
  return String(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}
