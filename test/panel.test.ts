import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PanelContext } from '../../application';
import { AGAIN_MS, frontierHost, STARTER, type EditorHandlers } from '../src/panel/frontier-host.ts';

type Version = { modifiedAt: number; sizeBytes: number } | null;

// As much of Frontier as the editor's panel uses: one Session's files, the deck's values, a confirm and a prompt.
function frontier(start: Record<string, { text: string; modifiedAt: number }> = {}) {
  const files = new Map(Object.entries(start));
  const calls: string[] = [];
  const watchers = new Map<string, { handler: (version: Version) => void; lost?: (failure: { retriable: boolean; message: string }) => void; ended: boolean }[]>();
  let values: Record<string, unknown> = {};
  let changed: (values: Record<string, unknown>) => void = () => undefined;
  let clock = 1000;
  const confirms: (boolean | 'extra')[] = [];
  const prompts: (Record<string, string> | null)[] = [];
  const preferences = new Map<string, unknown>();
  const toasts: string[] = [];
  const held: (() => void)[] = [];
  const state = { holdSaves: false, sessionAnswer: undefined as unknown, readAnswer: undefined as unknown, watchAnswer: undefined as unknown, handsOwnValuesBack: false };
  const session = {
    id: 'session-1',
    directory: () => '/work/repo',
    branch: () => 'draw-the-plan',
    files: {
      read: async ({ path }: { path: string }) => {
        calls.push(`read ${path}`);
        if (state.readAnswer !== undefined) return state.readAnswer;
        const file = files.get(path);
        if (file === undefined) return { ok: false, retriable: false, message: `Nothing is at ${path}.` };
        return { ok: true, value: { path, text: file.text, data: new TextEncoder().encode(file.text), sizeBytes: file.text.length, lines: 1, modifiedAt: file.modifiedAt, truncatedAt: null } };
      },
      save: async ({ path, content, modifiedAt }: { path: string; content: string; modifiedAt: number | null }) => {
        calls.push(`save ${path} over ${modifiedAt}`);
        if (state.holdSaves) await new Promise<void>((resolve) => held.push(resolve));
        const there = files.get(path);
        if ((there?.modifiedAt ?? null) !== modifiedAt) return { ok: true, value: { saved: false, modifiedAt: there?.modifiedAt ?? null } };
        clock += 1;
        files.set(path, { text: content, modifiedAt: clock });
        return { ok: true, value: { saved: true, modifiedAt: clock } };
      },
      write: async ({ path, content }: { path: string; content: string | Uint8Array }) => {
        calls.push(`write ${path} ${typeof content === 'string' ? 'text' : `${content.length} bytes`}`);
        return { ok: true, value: undefined };
      },
      watch: async ({ path }: { path: string }, handler: (version: Version) => void) => {
        calls.push(`watch ${path}`);
        if (state.watchAnswer !== undefined) return state.watchAnswer;
        const watcher: { handler: (version: Version) => void; lost?: (failure: { retriable: boolean; message: string }) => void; ended: boolean } = { handler, ended: false };
        watchers.set(path, [...(watchers.get(path) ?? []), watcher]);
        const file = files.get(path);
        handler(file === undefined ? null : { modifiedAt: file.modifiedAt, sizeBytes: file.text.length });
        return { ok: true, value: { unsubscribe: () => { watcher.ended = true; calls.push(`unwatch ${path}`); }, onLost: (lost: (failure: { retriable: boolean; message: string }) => void) => { watcher.lost = lost; } } };
      },
    },
  };
  const context = {
    applicationId: 'github.com/frontierengineer/application-whiteboard',
    translate: (token: string, values: Record<string, string | number> = {}) => [token, ...Object.values(values)].join(' '),
    sessions: {
      get: async (id: string) => state.sessionAnswer ?? (id === session.id ? { ok: true, value: session } : { ok: false, retriable: false, message: 'No such Session.', field: 'sessionId' }),
      list: async () => ({ ok: true, value: [session] }),
    },
    instance: { values: () => values, onValuesChanged: (handler: typeof changed) => { changed = handler; return { unsubscribe: () => undefined }; } },
    panel: { setValues: async (next: Record<string, unknown>) => { values = { ...values, ...next }; calls.push(`values ${JSON.stringify(next)}`); if (state.handsOwnValuesBack) changed(values); return { ok: true, value: undefined }; } },
    modals: {
      confirm: async (options: { title: string; message: string; confirmLabel?: string; danger?: boolean }) => { calls.push(`confirm ${options.title}: ${options.message} [${options.confirmLabel}]${options.danger === true ? ' danger' : ''}`); return { ok: true, value: confirms.shift() ?? false }; },
      prompt: async (options: { title: string; fields: { key: string }[] }) => { calls.push(`prompt ${options.title}: ${options.fields.map((field) => field.key).join(', ')}`); return { ok: true, value: prompts.shift() ?? null }; },
    },
    toasts: { show: async ({ text }: { text: string }) => { toasts.push(text); return { ok: true, value: undefined }; } },
    surfacePreferences: {
      get: (key: string, fallback: unknown = null) => (preferences.has(key) ? preferences.get(key) : fallback),
      set: (key: string, value: unknown) => { preferences.set(key, value); },
      delete: (key: string) => { preferences.delete(key); },
    },
  };
  const agentWrites = (path: string, text: string): void => {
    clock += 1;
    files.set(path, { text, modifiedAt: clock });
    for (const watcher of watchers.get(path) ?? []) if (!watcher.ended) watcher.handler({ modifiedAt: clock, sizeBytes: text.length });
  };
  const removed = (path: string): void => {
    files.delete(path);
    for (const watcher of watchers.get(path) ?? []) if (!watcher.ended) watcher.handler(null);
  };
  const lose = (path: string, retriable: boolean): void => {
    for (const watcher of watchers.get(path) ?? []) if (!watcher.ended) { watcher.ended = true; watcher.lost?.({ retriable, message: 'The Worker dropped.' }); }
  };
  return {
    context: context as unknown as PanelContext, files, calls, confirms, prompts, preferences, toasts, state, held, agentWrites, removed, lose,
    open: (file?: { sessionId: string; path: string }) => { values = file === undefined ? {} : { file }; },
    hand: (file: { sessionId: string; path: string }) => { values = { file }; changed(values); },
  };
}

function editor() {
  const shown: string[] = [];
  const handlers: EditorHandlers = {
    doc: ({ text, version, file, fresh }) => { shown.push(`doc ${file} v${version} ${fresh ? 'fresh' : 'changed'}: ${text}`); },
    none: (create, heading, act, does) => { shown.push(`none: ${heading} [${act}: ${does}]`); creates.push(create); },
    problem: (message) => { shown.push(`problem: ${message}`); },
    again: () => { shown.push('again'); },
    said: (message) => { shown.push(`said: ${message}`); },
  };
  const creates: (() => Promise<void>)[] = [];
  return { shown, handlers, creates };
}

const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5));
const plan = { sessionId: 'session-1', path: 'docs/plan.whiteboard' };
const rasterize = async (): Promise<Uint8Array> => new Uint8Array([1, 2, 3]);

test('the panel reads the file it was opened with through its Session, and follows it', async () => {
  const there = frontier({ 'docs/plan.whiteboard': { text: 'A', modifiedAt: 7 } });
  there.open(plan);
  const { shown, handlers } = editor();
  await frontierHost(there.context, rasterize).open(handlers);
  assert.deepEqual(shown, ['doc plan.whiteboard v7 fresh: A']);
  assert.deepEqual(there.calls, ['read docs/plan.whiteboard', 'watch docs/plan.whiteboard']);
});

test('a change an Agent makes to the file is read and shown as it happens, and a version already shown is not read again', async () => {
  const there = frontier({ 'docs/plan.whiteboard': { text: 'A', modifiedAt: 7 } });
  there.open(plan);
  const { shown, handlers } = editor();
  await frontierHost(there.context, rasterize).open(handlers);
  there.agentWrites('docs/plan.whiteboard', 'A\nB');
  await settled();
  assert.deepEqual(shown.slice(1), ['doc plan.whiteboard v1001 changed: A\nB']);
  assert.equal(there.calls.filter((call) => call.startsWith('read')).length, 2);
});

test('a save is made only over the version that was read, and its own echo from the watch is not read again', async () => {
  const there = frontier({ 'docs/plan.whiteboard': { text: 'A', modifiedAt: 7 } });
  there.open(plan);
  const { shown, handlers } = editor();
  const host = frontierHost(there.context, rasterize);
  await host.open(handlers);
  assert.deepEqual(await host.save('A2', 7), { saved: true, version: 1001 });
  assert.equal(there.files.get('docs/plan.whiteboard')?.text, 'A2');
  assert.ok(there.calls.includes('save docs/plan.whiteboard over 7'));
  there.agentWrites('docs/plan.whiteboard', 'A2');
  await settled();
  assert.deepEqual(shown.length, 2, 'the Agent\'s later write is shown');
});

test('a save over a file an Agent changed meanwhile asks the person, and keeps theirs over the new version when they say so', async () => {
  const there = frontier({ 'docs/plan.whiteboard': { text: 'A', modifiedAt: 7 } });
  there.open(plan);
  const host = frontierHost(there.context, rasterize);
  await host.open(editor().handlers);
  there.files.set('docs/plan.whiteboard', { text: 'AGENT', modifiedAt: 9 });
  there.confirms.push(true);
  assert.deepEqual(await host.save('MINE', 7), { saved: true, version: 1001 });
  assert.equal(there.files.get('docs/plan.whiteboard')?.text, 'MINE');
  assert.equal(there.calls.filter((call) => call.startsWith('confirm ') && call.includes('docs/plan.whiteboard')).length, 1);
  assert.ok(there.calls.includes('save docs/plan.whiteboard over 9'));
});

test('a person who takes the file as it is now is handed its text, and nothing of theirs is written', async () => {
  const there = frontier({ 'docs/plan.whiteboard': { text: 'A', modifiedAt: 7 } });
  there.open(plan);
  const host = frontierHost(there.context, rasterize);
  await host.open(editor().handlers);
  there.files.set('docs/plan.whiteboard', { text: 'AGENT', modifiedAt: 9 });
  there.confirms.push(false);
  assert.deepEqual(await host.save('MINE', 7), { saved: false, text: 'AGENT', version: 9 });
  assert.equal(there.files.get('docs/plan.whiteboard')?.text, 'AGENT');
});

test('a file changed to the very text being saved asks nobody', async () => {
  const there = frontier({ 'docs/plan.whiteboard': { text: 'A', modifiedAt: 7 } });
  there.open(plan);
  const host = frontierHost(there.context, rasterize);
  await host.open(editor().handlers);
  there.files.set('docs/plan.whiteboard', { text: 'SAME', modifiedAt: 9 });
  assert.deepEqual(await host.save('SAME', 7), { saved: true, version: 9 });
  assert.equal(there.calls.some((call) => call.startsWith('confirm')), false);
});

test('handed the next file, the panel settles the save in flight on the one before, stops following it, and shows the next from its start', async () => {
  const there = frontier({ 'docs/plan.whiteboard': { text: 'A', modifiedAt: 7 }, 'other.whiteboard': { text: 'O', modifiedAt: 3 } });
  there.open(plan);
  const { shown, handlers } = editor();
  const host = frontierHost(there.context, rasterize);
  await host.open(handlers);
  there.state.holdSaves = true;
  const saving = host.save('A2', 7);
  await settled();
  there.hand({ sessionId: 'session-1', path: 'other.whiteboard' });
  await settled();
  assert.equal(shown.length, 1, 'nothing of the next file shows while the save is in flight');
  there.state.holdSaves = false;
  there.held.shift()?.();
  assert.deepEqual(await saving, { saved: true, version: 1001 });
  await settled();
  assert.deepEqual(shown.slice(1), ['doc other.whiteboard v3 fresh: O']);
  assert.ok(there.calls.indexOf('unwatch docs/plan.whiteboard') < there.calls.indexOf('read other.whiteboard'));
  there.agentWrites('docs/plan.whiteboard', 'LATE');
  await settled();
  assert.equal(shown.length, 2, 'the file before is followed no more');
});

test('a panel placed in a deck by hand has no file, and its one act makes a whiteboard in a Session and opens it', async () => {
  const there = frontier();
  there.open();
  const { shown, handlers, creates } = editor();
  const host = frontierHost(there.context, rasterize);
  await host.open(handlers);
  assert.deepEqual(shown, ['none: empty.heading [new.title: new.info]']);
  assert.deepEqual(await host.save('X', null), { failed: 'file.none' });
  there.prompts.push({ sessionId: 'session-1', path: 'boards/new' });
  await creates[0]!();
  await settled();
  assert.ok(there.calls.includes('prompt new.title: sessionId, path'));
  assert.ok(there.calls.includes('save boards/new.whiteboard over null'));
  assert.equal(there.files.get('boards/new.whiteboard')?.text, STARTER);
  assert.ok(there.calls.includes('values {"file":{"sessionId":"session-1","path":"boards/new.whiteboard"}}'));
  assert.deepEqual(shown.slice(1), [`doc new.whiteboard v1001 fresh: ${STARTER}`]);
});

test('the act opens a whiteboard that is there already as it is, and a prompt dismissed makes nothing', async () => {
  const there = frontier({ 'docs/plan.whiteboard': { text: 'A', modifiedAt: 7 } });
  there.open();
  const { shown, handlers, creates } = editor();
  await frontierHost(there.context, rasterize).open(handlers);
  await creates[0]!();
  assert.equal(there.calls.some((call) => call.startsWith('save')), false);
  there.prompts.push({ sessionId: 'session-1', path: 'docs/plan.whiteboard' });
  await creates[0]!();
  await settled();
  assert.equal(there.files.get('docs/plan.whiteboard')?.text, 'A');
  assert.deepEqual(shown.slice(1), ['doc plan.whiteboard v7 fresh: A']);
});

test('a file cut short, one that is not text, one that is not there and a Session that is gone are said in place of a board, and none is saved over', async () => {
  for (const [answer, said] of [
    [{ ok: true, value: { path: 'docs/plan.whiteboard', text: 'A', modifiedAt: 7, truncatedAt: 1_048_576 } }, 'problem: file.cut docs/plan.whiteboard'],
    [{ ok: true, value: { path: 'docs/plan.whiteboard', text: null, modifiedAt: 7, truncatedAt: null } }, 'problem: file.binary docs/plan.whiteboard'],
    [{ ok: false, retriable: false, message: 'Nothing is at docs/plan.whiteboard.' }, 'problem: Nothing is at docs/plan.whiteboard.'],
  ] as const) {
    const there = frontier({ 'docs/plan.whiteboard': { text: 'A', modifiedAt: 7 } });
    there.state.readAnswer = answer;
    there.open(plan);
    const { shown, handlers } = editor();
    const host = frontierHost(there.context, rasterize);
    await host.open(handlers);
    assert.deepEqual(shown, [said]);
    assert.deepEqual(await host.save('X', 7), { failed: 'file.none' });
    assert.equal(there.calls.some((call) => call.startsWith('save')), false);
  }
  const there = frontier();
  there.state.sessionAnswer = { ok: false, retriable: false, message: 'No such Session.' };
  there.open(plan);
  const { shown, handlers } = editor();
  await frontierHost(there.context, rasterize).open(handlers);
  assert.deepEqual(shown, ['problem: No such Session.']);
});

test('a file removed is said, and the next save makes it again', async () => {
  const there = frontier({ 'docs/plan.whiteboard': { text: 'A', modifiedAt: 7 } });
  there.open(plan);
  const { shown, handlers } = editor();
  const host = frontierHost(there.context, rasterize);
  await host.open(handlers);
  there.removed('docs/plan.whiteboard');
  await settled();
  assert.deepEqual(shown.slice(1), ['said: file.gone docs/plan.whiteboard']);
  assert.deepEqual(await host.save('A', 7), { saved: true, version: 1001 });
  assert.ok(there.calls.includes('save docs/plan.whiteboard over null'));
});

const unreachable = { ok: false, unavailable: true, message: 'The Worker cannot be reached.' };
const passed = async (ms: number): Promise<void> => {
  mock.timers.tick(ms);
  for (let turn = 0; turn < 5; turn += 1) await new Promise<void>((resolve) => { setImmediate(resolve); });
};

test('a file whose connection dropped is followed again until it holds, and what an Agent changed meanwhile is shown', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const there = frontier({ 'docs/plan.whiteboard': { text: 'A', modifiedAt: 7 } });
    there.open(plan);
    const { shown, handlers } = editor();
    await frontierHost(there.context, rasterize).open(handlers);
    const watches = (): number => there.calls.filter((call) => call === 'watch docs/plan.whiteboard').length;
    there.lose('docs/plan.whiteboard', true);
    there.agentWrites('docs/plan.whiteboard', 'A\nB');
    there.state.watchAnswer = unreachable;
    await passed(AGAIN_MS);
    await passed(AGAIN_MS);
    assert.deepEqual([watches(), shown.length], [3, 1], 'asked again each time, and nothing said of it');
    there.state.watchAnswer = undefined;
    await passed(AGAIN_MS);
    assert.equal(watches(), 4);
    assert.deepEqual(shown.slice(1).sort(), ['again', 'doc plan.whiteboard v1001 changed: A\nB']);
    await passed(AGAIN_MS * 5);
    assert.equal(watches(), 4, 'one that holds is not asked for again');
    there.lose('docs/plan.whiteboard', false);
    await passed(AGAIN_MS);
    assert.deepEqual([watches(), shown.at(-1)], [4, 'said: file.lost']);
  } finally {
    mock.timers.reset();
  }
});

test('a file that cannot be reached as the panel opens says why and shows once it can be; one that is refused is not asked for again', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const there = frontier({ 'docs/plan.whiteboard': { text: 'A', modifiedAt: 7 }, 'other.whiteboard': { text: 'O', modifiedAt: 3 } });
    there.state.sessionAnswer = unreachable;
    there.open(plan);
    const { shown, handlers } = editor();
    await frontierHost(there.context, rasterize).open(handlers);
    assert.deepEqual(shown, ['problem: The Worker cannot be reached.']);
    there.state.sessionAnswer = undefined;
    await passed(AGAIN_MS);
    assert.deepEqual(shown.slice(1), ['doc plan.whiteboard v7 fresh: A']);

    there.state.readAnswer = unreachable;
    there.hand({ sessionId: 'session-1', path: 'gone.whiteboard' });
    await passed(0);
    there.state.readAnswer = undefined;
    there.hand({ sessionId: 'session-1', path: 'other.whiteboard' });
    await passed(AGAIN_MS * 3);
    assert.deepEqual(shown.slice(2), ['problem: The Worker cannot be reached.', 'doc other.whiteboard v3 fresh: O'], 'the file handed next is the one that shows');

    there.hand({ sessionId: 'session-1', path: 'gone.whiteboard' });
    await passed(AGAIN_MS * 3);
    assert.equal(there.calls.filter((call) => call === 'read gone.whiteboard').length, 2);
  } finally {
    mock.timers.reset();
  }
});

test('an export is written beside the whiteboard in its Session, as SVG text or PNG bytes', async () => {
  const there = frontier({ 'docs/plan.whiteboard': { text: 'A', modifiedAt: 7 } });
  there.open(plan);
  const host = frontierHost(there.context, rasterize);
  await host.open(editor().handlers);
  assert.equal(await host.exportAs('svg', '<svg/>'), 'export.saved docs/plan.svg');
  assert.equal(await host.exportAs('png', '<svg/>'), 'export.saved docs/plan.png');
  assert.deepEqual(there.calls.filter((call) => call.startsWith('write')), ['write docs/plan.svg text', 'write docs/plan.png 3 bytes']);
});

test('a board the page cannot draw as a picture is said, and nothing is written', async () => {
  const there = frontier({ 'docs/plan.whiteboard': { text: 'A', modifiedAt: 7 } });
  there.open(plan);
  const host = frontierHost(there.context, async () => null);
  await host.open(editor().handlers);
  assert.equal(await host.exportAs('png', '<svg/>'), 'export.undrawn');
  assert.equal(there.calls.some((call) => call.startsWith('write')), false);
});

test('what the editor remembers on this Surface is kept in its preferences, as no view has browser storage', () => {
  const there = frontier();
  const { storage } = frontierHost(there.context, rasterize);
  assert.equal(storage.get('wb.minimap'), null);
  storage.set('wb.minimap', '1');
  assert.equal(storage.get('wb.minimap'), '1');
  assert.equal(there.preferences.get('wb.minimap'), '1');
  storage.remove('wb.minimap');
  assert.equal(storage.get('wb.minimap'), null);
});

test('the editor\'s words are Frontier\'s translations by token', () => {
  const host = frontierHost(frontier().context, rasterize);
  assert.equal(host.say('bar.undo'), 'bar.undo');
  assert.equal(host.say('selection.count', { count: 3 }), 'selection.count 3', 'Frontier places the values');
});

test('what the editor is about to destroy is asked of the person in Frontier\'s own modal, as a view has no dialogs of its own', async () => {
  const there = frontier();
  const host = frontierHost(there.context, rasterize);
  there.confirms.push(true);
  assert.equal(await host.ask('Resolving deletes this discussion and its 2 comments.', 'Resolve'), true);
  assert.equal(await host.ask('Resolving deletes this discussion and its 2 comments.', 'Resolve'), false);
  assert.deepEqual(there.calls.filter((call) => call.startsWith('confirm')), Array(2).fill('confirm ask.title: Resolving deletes this discussion and its 2 comments. [Resolve] danger'));
});

test('the whiteboard its act made shows once, whether or not Frontier hands a Panel the values it set itself', async () => {
  for (const handsOwnValuesBack of [false, true]) {
    const there = frontier();
    there.state.handsOwnValuesBack = handsOwnValuesBack;
    there.open();
    const { shown, handlers, creates } = editor();
    const host = frontierHost(there.context, rasterize);
    await host.open(handlers);
    there.prompts.push({ sessionId: 'session-1', path: 'boards/new' });
    await creates[0]!();
    await settled();
    assert.deepEqual(shown.slice(1), [`doc new.whiteboard v1001 fresh: ${STARTER}`]);
    assert.deepEqual(there.calls.filter((call) => call.startsWith('watch')), ['watch boards/new.whiteboard']);
  }
});
