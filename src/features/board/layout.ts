/** Board geometry and small formatting helpers for the Doomsday board UI. */
import { HEROES, SETS, TILES, type TileDef } from '../../../backend/src/shared/board';
import type { GameState } from '../../../backend/src/shared/protocol';

export type Side = 'bottom' | 'left' | 'top' | 'right' | 'corner';

/**
 * 32 tiles on a 9×9 grid, clockwise from START in the bottom-right corner
 * (bottom row runs right → left, like the classic board).
 */
export function cellOf(i: number): { row: number; col: number; side: Side } {
  if (i % 8 === 0) {
    const corners = [
      { row: 9, col: 9 },
      { row: 9, col: 1 },
      { row: 1, col: 1 },
      { row: 1, col: 9 },
    ] as const;
    return { ...corners[i / 8]!, side: 'corner' };
  }
  if (i < 8) return { row: 9, col: 9 - i, side: 'bottom' };
  if (i < 16) return { row: 9 - (i - 8), col: 1, side: 'left' };
  if (i < 24) return { row: 1, col: 1 + (i - 16), side: 'top' };
  return { row: 1 + (i - 24), col: 9, side: 'right' };
}

export const cr = (n: number) => `₡${n.toLocaleString('en-US')}`;

export function tileColor(t: TileDef): string | null {
  if (t.kind === 'property') return SETS[t.set].color;
  return null;
}

export const KIND_GLYPH: Partial<Record<TileDef['kind'], string>> = {
  start: '★',
  vault: '▦',
  rift: '◎',
  throne: '♛',
  travel: '✈',
  lab: '⚙',
  card: '?',
  tax: '₡',
};

export const tileLabel = (i: number) => TILES[i]!.name;

export function heroOf(s: GameState, id: string) {
  return HEROES[s.players[id]!.hero];
}

export const PHASE_TEXT: Record<GameState['phase'], string> = {
  pre: 'to roll',
  rolling: 'rolling on-chain',
  dice: 'deciding on the dice',
  buy: 'deciding to buy',
  auction: 'auction',
  debt: 'in debt',
  post: 'wrapping up the turn',
  over: 'game over',
};
