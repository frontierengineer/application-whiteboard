// The editor as a Panel, reading, saving and following its file through Frontier.

import type { PanelContext, PanelMountAnswer } from '../../../application';
import { drawEditor } from '../editor/draw.js';
import { setHost } from '../editor/host.js';
import { setWords } from '../core/words.js';
import { charts, router } from './engines.ts';
import { frontierHost } from './frontier-host.ts';
import { rasterize } from './png.ts';

export async function mountBoard(context: PanelContext): Promise<Awaited<PanelMountAnswer>> {
  setHost({ ...frontierHost(context, rasterize), charts, router });
  setWords((token: string, values?: Record<string, string | number>) => context.translate(token, values));
  drawEditor(document);
  await import('../editor/app.js');
}
