// What the editor needs of where it runs, answered by Frontier: the file of a
// Session's Workspace the panel was opened with, read, saved and followed
// through that Session, whichever Worker holds it.

import { STARTER } from '../core/starter.js';
import type { Failure, PanelContext, Session, Subscription, Unavailable, WorkspaceFileVersion } from '../../../application';

export const ENDING = '.whiteboard';
export { STARTER };

export interface ShownDocument {
  text: string;
  // Opaque to the editor: what a save is made over. null while no file is there.
  version: number | null;
  // The file's name, for what an export is called.
  file: string;
  // A file the editor has not shown before: its history and view start over.
  fresh: boolean;
}

export interface EditorHandlers {
  doc(shown: ShownDocument): void;
  // No file is open: `heading` says so, and `create` is the act, named
  // `act`, that opens one; `does` is the sentence said of it.
  none(create: () => Promise<void>, heading: string, act: string, does: string): void;
  // Shown in place of the board.
  problem(message: string): void;
  // The file is followed again after it could not be: what was not saved is saved now.
  again(): void;
  // Shown briefly over the board.
  said(message: string): void;
}

export type Saved = { saved: true; version: number | null } | { saved: false; text: string; version: number | null } | { failed: string };

// What src/editor/host.js asks for, less the chart and line engines.
export interface EditorHost {
  storage: { get(key: string): string | null; set(key: string, value: string): void; remove(key: string): void };
  open(handlers: EditorHandlers): Promise<void>;
  save(text: string, base: number | null): Promise<Saved>;
  exportAs(kind: 'svg' | 'png', svg: string): Promise<string>;
  // The editor's words, by token.
  say(token: string, values?: Record<string, string | number>): string;
  // Whether the person agreed to `message`, pressing the button named `yes`.
  ask(message: string, yes: string): Promise<boolean>;
}

interface OpenFile {
  session: Session;
  path: string;
  version: number | null;
  watching: Subscription | null;
  closed: boolean;
}

type Refusal = Failure | Unavailable;

// How long after the connection to a file is lost, or cannot be made, it is tried again.
export const AGAIN_MS = 2000;

const passing = (refused: Refusal): boolean => 'unavailable' in refused || refused.retriable;

const nameOf = (path: string): string => path.split('/').at(-1) ?? path;
const stemOf = (path: string): string => path.replace(/\.[^./]+$/, '');
const withEnding = (path: string): string => (path.toLowerCase().endsWith(ENDING) ? path : `${path}${ENDING}`);

export function frontierHost(context: PanelContext, rasterize: (svg: string) => Promise<Uint8Array | null>): EditorHost {
  const say = (token: string, path = ''): string => context.translate(token, path === '' ? undefined : { path });
  let handlers: EditorHandlers | null = null;
  let current: OpenFile | null = null;
  let saving: Promise<unknown> = Promise.resolve();
  let showing: Promise<void> = Promise.resolve();
  // The values handed over last, which a file that could not be reached is asked for again by.
  let wanted: { file?: unknown } = {};
  let again: ReturnType<typeof setTimeout> | undefined;
  const later = (run: () => void): void => {
    clearTimeout(again);
    again = setTimeout(run, AGAIN_MS);
  };

  const close = (): void => {
    clearTimeout(again);
    if (current === null) return;
    current.closed = true;
    current.watching?.unsubscribe();
    current = null;
  };

  const read = async (file: OpenFile): Promise<{ text: string; version: number } | { refused: string; passing: boolean }> => {
    const answered = await file.session.files.read({ path: file.path });
    if (!answered.ok) return { refused: answered.message, passing: passing(answered) };
    if (answered.value.truncatedAt !== null) return { refused: say('file.cut', file.path), passing: false };
    if (answered.value.text === null) return { refused: say('file.binary', file.path), passing: false };
    return { text: answered.value.text, version: answered.value.modifiedAt };
  };

  const changed = async (file: OpenFile, version: WorkspaceFileVersion | null): Promise<void> => {
    if (file.closed) return;
    if (version === null) {
      if (file.version === null) return;
      file.version = null;
      handlers?.said(say('file.gone', file.path));
      return;
    }
    if (version.modifiedAt === file.version) return;
    await saving;
    if (file.closed || version.modifiedAt === file.version) return;
    const now = await read(file);
    if (file.closed) return;
    if ('refused' in now) { handlers?.said(now.refused); return; }
    file.version = now.version;
    handlers?.doc({ text: now.text, version: now.version, file: nameOf(file.path), fresh: false });
  };

  // A connection that dropped is made again until it holds. Following hands over the file's version at once, so what
  // changed meanwhile is read then.
  const follow = async (file: OpenFile, after = false): Promise<void> => {
    const watched = await file.session.files.watch({ path: file.path }, (version) => { void changed(file, version); });
    if (file.closed) { if (watched.ok) watched.value.unsubscribe(); return; }
    if (!watched.ok) {
      if (!after || !passing(watched)) handlers?.said(watched.message);
      if (passing(watched)) later(() => { if (!file.closed) void follow(file, true); });
      return;
    }
    file.watching = watched.value;
    watched.value.onLost?.((failure) => {
      if (file.closed) return;
      if (failure.retriable) later(() => { if (!file.closed) void follow(file, true); });
      else handlers?.said(say('file.lost'));
    });
    if (after) handlers?.again();
  };

  const create = async (): Promise<void> => {
    const sessions = await context.sessions.list();
    if (!sessions.ok) { handlers?.said(sessions.message); return; }
    const asked = await context.modals.prompt({
      title: say('new.title'),
      fields: [
        { type: 'select', key: 'sessionId', label: say('new.session'), required: true, emptyHint: say('new.session.none'), choices: sessions.value.map((session) => ({ value: session.id, label: session.branch() ?? session.directory() })) },
        { type: 'text', key: 'path', label: say('new.path'), required: true, default: `board${ENDING}` },
      ],
    });
    if (!asked.ok) { handlers?.said(asked.message); return; }
    if (asked.value === null) return;
    const sessionId = String(asked.value.sessionId ?? '');
    const path = withEnding(String(asked.value.path ?? '').trim());
    const session = await context.sessions.get(sessionId);
    if (!session.ok) { handlers?.said(session.message); return; }
    const made = await session.value.files.save({ path, content: STARTER, modifiedAt: null });
    if (!made.ok) { handlers?.said(made.message); return; }
    const kept = await context.panel.setValues({ file: { sessionId, path } });
    if (!kept.ok) handlers?.said(kept.message);
    await inTurn({ file: { sessionId, path } });
  };

  // Why the file does not show, in its place; where that may pass, it is asked for again.
  const unreached = (why: string, mayPass: boolean): void => {
    handlers?.problem(why);
    if (mayPass) later(() => { void inTurn(wanted); });
  };

  const show = async (values: { file?: unknown }): Promise<void> => {
    await saving;
    const asked = values.file as { sessionId?: unknown; path?: unknown } | undefined;
    if (current !== null && !current.closed && asked !== undefined && asked.sessionId === current.session.id && asked.path === current.path) return;
    close();
    if (asked === undefined || typeof asked.sessionId !== 'string' || typeof asked.path !== 'string') { handlers?.none(create, say('empty.heading'), say('new.title'), say('new.info')); return; }
    const session = await context.sessions.get(asked.sessionId);
    if (!session.ok) { unreached(session.message, passing(session)); return; }
    const file: OpenFile = { session: session.value, path: asked.path, version: null, watching: null, closed: false };
    const first = await read(file);
    if ('refused' in first) { unreached(first.refused, first.passing); return; }
    file.version = first.version;
    current = file;
    handlers?.doc({ text: first.text, version: first.version, file: nameOf(file.path), fresh: true });
    await follow(file);
  };

  const inTurn = (values: { file?: unknown }): Promise<void> => {
    wanted = values;
    showing = showing.then(() => show(values));
    return showing;
  };

  const saveOver = async (file: OpenFile, text: string, base: number | null, asking: boolean): Promise<Saved> => {
    const answered = await file.session.files.save({ path: file.path, content: text, modifiedAt: base });
    if (!answered.ok) return { failed: answered.message };
    if (answered.value.saved) {
      file.version = answered.value.modifiedAt;
      return { saved: true, version: answered.value.modifiedAt };
    }
    if (answered.value.modifiedAt === null) return saveOver(file, text, null, asking);
    const now = await read(file);
    if ('refused' in now) return { failed: now.refused };
    if (now.text === text) {
      file.version = now.version;
      return { saved: true, version: now.version };
    }
    const mine = asking ? await context.modals.confirm({ title: say('file.changed.title'), message: say('file.changed.message', file.path), confirmLabel: say('file.changed.keep') }) : null;
    if (mine !== null && mine.ok && mine.value === true) return saveOver(file, text, now.version, false);
    file.version = now.version;
    return { saved: false, text: now.text, version: now.version };
  };

  return {
    storage: {
      get: (key) => { const kept = context.surfacePreferences.get<unknown>(key); return typeof kept === 'string' ? kept : null; },
      set: (key, value) => { context.surfacePreferences.set(key, value); },
      remove: (key) => { context.surfacePreferences.delete(key); },
    },
    async open(given) {
      handlers = given;
      context.instance.onValuesChanged((values) => { void inTurn(values); });
      await inTurn(context.instance.values());
    },
    save(text, base) {
      const file = current;
      const next = saving.then((): Promise<Saved> | Saved => (file === null || file.closed ? { failed: say('file.none') } : saveOver(file, text, file.version === null ? null : base, true)));
      saving = next;
      return next;
    },
    say: (token, values) => context.translate(token, values),
    async ask(message, yes) {
      const answered = await context.modals.confirm({ title: say('ask.title'), message, confirmLabel: yes, danger: true });
      return answered.ok && answered.value === true;
    },
    async exportAs(kind, svg) {
      const file = current;
      if (file === null) return say('file.none');
      const path = `${stemOf(file.path)}.${kind}`;
      const content = kind === 'svg' ? svg : await rasterize(svg);
      if (content === null) return say('export.undrawn');
      const written = await file.session.files.write({ path, content });
      return written.ok ? say('export.saved', path) : written.message;
    },
  };
}
