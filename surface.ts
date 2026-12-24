import type { SurfaceRegistration } from '../application';
import { mountBoard } from './src/panel/board.ts';

export const registration = {
  panels: {
    board: { mount: (context) => mountBoard(context) },
  },
} satisfies SurfaceRegistration;
