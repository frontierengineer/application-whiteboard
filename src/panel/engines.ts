// The chart and line engines, from the bundle itself: a Panel has no server to
// fetch them from.

import { makeVegaEngine } from '../core/figures.js';
import { LIBAVOID_WASM } from '../../vendor/libavoid/libavoid.wasm.js';

export async function charts(): Promise<unknown> {
  const [vega, vegaLite, { expressionInterpreter }] = await Promise.all([import('vega'), import('vega-lite'), import('vega-interpreter')]);
  return makeVegaEngine(vega, vegaLite, expressionInterpreter);
}

export async function router(): Promise<unknown> {
  const { AvoidLib } = await import('libavoid-js');
  await AvoidLib.load(`data:application/wasm;base64,${LIBAVOID_WASM}`);
  return AvoidLib.getInstance();
}
