/**
 * Where each hero is drawn, which way it faces, and the walk animation.
 * The engine jumps straight to the new tile; here the pawn walks there one
 * tile at a time and turns to face its direction of travel, using the four
 * renders (front / side / back / three-quarter).
 */
import { useEffect, useRef, useState } from 'react';
import { BOARD_SIZE, type HeroView } from '../../../backend/src/shared/board';
import type { GameState } from '../../../backend/src/shared/protocol';
import { sfx } from './sfx';

export interface Pawn {
  pos: number;
  view: HeroView;
  flip: boolean;
  /** Bumps on every hop so the hop animation restarts. */
  hop: number;
  walking: boolean;
  /** Bumps on a teleport (vault, swap, card warp). */
  warp: number;
}

export const STEP_MS = 190;

/**
 * Facing for one step. The camera looks at the board from the START side
 * (bottom edge); renders' side view faces right.
 */
function facing(from: number, dir: 1 | -1): { view: HeroView; flip: boolean } {
  const edge = Math.floor((dir === 1 ? from : (from - 1 + BOARD_SIZE) % BOARD_SIZE) / 8); // 0 bottom, 1 left, 2 top, 3 right
  if (dir === 1) {
    return [
      { view: 'side', flip: true }, // bottom row runs right → left
      { view: 'back', flip: false }, // up the left side, away from the camera
      { view: 'side', flip: false }, // top row, left → right
      { view: 'front', flip: false }, // down the right side, toward the camera
    ][edge] as { view: HeroView; flip: boolean };
  }
  return [
    { view: 'side', flip: false },
    { view: 'front', flip: false },
    { view: 'side', flip: true },
    { view: 'back', flip: false },
  ][edge] as { view: HeroView; flip: boolean };
}

const idle = (pos: number): Pawn => ({ pos, view: 'three_quarter', flip: false, hop: 0, walking: false, warp: 0 });

export function usePawns(board: GameState): Record<string, Pawn> {
  const [pawns, setPawns] = useState<Record<string, Pawn>>(() =>
    Object.fromEntries(board.order.map((id) => [id, idle(board.players[id]!.pos)])),
  );
  /** Tile each pawn is drawn on right now (updated as steps play). */
  const shown = useRef<Record<string, number>>(
    Object.fromEntries(board.order.map((id) => [id, board.players[id]!.pos])),
  );
  const timers = useRef<Record<string, number[]>>({});
  const reduced = useRef(false);
  useEffect(() => {
    reduced.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return () => Object.values(timers.current).flat().forEach((t) => window.clearTimeout(t));
  }, []);

  const key = board.order.map((id) => `${id}:${board.players[id]!.pos}`).join('|');

  useEffect(() => {
    for (const id of board.order) {
      const target = board.players[id]!.pos;
      const from = shown.current[id] ?? target;
      if (from === target) continue;
      (timers.current[id] ?? []).forEach((t) => window.clearTimeout(t));
      timers.current[id] = [];

      const fwd = (target - from + BOARD_SIZE) % BOARD_SIZE;
      const back = (from - target + BOARD_SIZE) % BOARD_SIZE;
      const walkedThere = board.lastMove?.player === id && board.lastMove.to === target;
      const dir: 1 | -1 | 0 = reduced.current || !walkedThere ? 0 : fwd <= 12 ? 1 : back <= 3 ? -1 : 0;

      if (dir === 0) {
        // Teleport: vault, swaps, pulls, card warps.
        shown.current[id] = target;
        setPawns((p) => ({ ...p, [id]: { ...(p[id] ?? idle(target)), pos: target, view: 'front', flip: false, walking: false, warp: (p[id]?.warp ?? 0) + 1 } }));
        timers.current[id]!.push(window.setTimeout(() => setPawns((p) => ({ ...p, [id]: { ...p[id]!, view: 'three_quarter' } })), 700));
        continue;
      }

      const steps = dir === 1 ? fwd : back;
      for (let k = 1; k <= steps; k++) {
        const prev = (from + dir * (k - 1) + BOARD_SIZE) % BOARD_SIZE;
        const pos = (from + dir * k + BOARD_SIZE) % BOARD_SIZE;
        const face = facing(prev, dir);
        timers.current[id]!.push(
          window.setTimeout(() => {
            shown.current[id] = pos;
            sfx.step();
            setPawns((p) => ({ ...p, [id]: { ...p[id]!, pos, ...face, hop: p[id]!.hop + 1, walking: k < steps } }));
          }, (k - 1) * STEP_MS),
        );
      }
      timers.current[id]!.push(
        window.setTimeout(
          () => setPawns((p) => ({ ...p, [id]: { ...p[id]!, view: 'three_quarter', flip: false, walking: false } })),
          steps * STEP_MS + 350,
        ),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return pawns;
}
